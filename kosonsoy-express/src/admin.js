// Kosonsoy Express — admin panel.
// Barcha foydalanuvchi ma'lumotlari DOM'ga textContent orqali yoziladi (XSS'dan himoya).
// Kirish: 1) email + parol (Supabase Auth, asosiy); 2) ADMIN_KEY (o'tish davri zaxirasi).
// Token, parol va kalit hech qachon konsolga yozilmaydi.
import { createClient } from '@supabase/supabase-js';

const API = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const SUPABASE_URL = (import.meta.env.VITE_SUPABASE_URL || '').trim();
const SUPABASE_KEY = (import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || '').trim();
const STATUSES = ['Qabul qilindi', 'Tayyorlanmoqda', 'Kuryerga topshirildi', 'Yetkazildi', 'Bekor qilindi'];
const KEY_STORAGE = 'ke-admin-key';
const AUTO_REFRESH_MS = 30000;

const $ = s => document.querySelector(s);
const keyEl = $('#key'), msg = $('#message'), tbody = $('#orders'), count = $('#count'), filterEl = $('#filter');
const loginForm = $('#loginForm'), emailEl = $('#email'), passEl = $('#password'), loginBtn = $('#loginBtn');
const sessionBox = $('#session'), whoEl = $('#who'), keyBox = $('#keyBox');
const fmt = n => new Intl.NumberFormat('uz-UZ').format(n) + ' so‘m';
let timer = null, loading = false;
let mode = null; // 'session' | 'key' | null

/** Frontendga faqat publishable/anon kalit berilishi mumkin. Secret yoki service_role kaliti rad etiladi. */
function isPublicKey(key) {
  if (!key || key.startsWith('sb_secret_')) return false;
  if (key.startsWith('sb_publishable_')) return true;
  try { return JSON.parse(atob(key.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon'; }
  catch { return false; }
}
const authConfigured = Boolean(SUPABASE_URL && SUPABASE_KEY);
const authSafe = authConfigured && isPublicKey(SUPABASE_KEY);
const supabase = authSafe
  ? createClient(SUPABASE_URL, SUPABASE_KEY, {
    // Sessiya faqat shu brauzer oynasi yopilguncha saqlanadi.
    auth: { storage: window.sessionStorage, storageKey: 'ke-admin-auth', persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  })
  : null;

keyEl.value = sessionStorage.getItem(KEY_STORAGE) || '';
for (const s of STATUSES) filterEl.append(new Option(s, s));

function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'className') node.className = v;
    else if (k === 'dataset') Object.assign(node.dataset, v);
    else node.setAttribute(k, v);
  }
  for (const c of children.flat()) if (c != null && c !== false) node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  return node;
}
const lines = arr => arr.flatMap((x, i) => (i ? [el('br'), x] : [x]));

function setMessage(text, kind = 'muted') { msg.textContent = text; msg.className = kind; }
function clearOrders(text = 'Buyurtmalarni ko‘rish uchun tizimga kiring.') {
  count.textContent = '—';
  tbody.replaceChildren(el('tr', {}, el('td', { colspan: '8' }, text)));
}

async function authHeaders() {
  if (mode === 'session' && supabase) {
    const { data } = await supabase.auth.getSession();
    const token = data.session?.access_token;
    if (token) return { authorization: `Bearer ${token}` };
    throw Object.assign(new Error('Sessiya tugagan. Qayta kiring.'), { status: 401 });
  }
  if (mode === 'key') return { 'x-admin-key': keyEl.value.trim() };
  throw Object.assign(new Error('Avval tizimga kiring.'), { status: 401 });
}

async function request(path, options = {}) {
  const r = await fetch(API + path, { ...options, headers: { ...(await authHeaders()), ...(options.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(data.error || `Server xatosi (${r.status})`), { status: r.status });
  return data;
}

async function handleAuthFailure(e) {
  if (e.status !== 401 && e.status !== 403) return false;
  stopAuto();
  if (mode === 'session') await supabase?.auth.signOut().catch(() => {});
  if (mode === 'key') sessionStorage.removeItem(KEY_STORAGE);
  mode = null;
  renderAuth();
  clearOrders();
  setMessage(e.message, 'error');
  return true;
}

function row(o) {
  const select = el('select', {}, STATUSES.map(s => el('option', s === o.status ? { selected: '' } : {}, s)));
  const phone = o.phone ? el('a', { href: 'tel:' + o.phone }, o.phone) : '';
  return el('tr', { dataset: { id: o.id } },
    el('td', {}, el('b', {}, o.id)),
    el('td', {}, new Date(o.createdAt).toLocaleString('uz-UZ')),
    el('td', {}, o.customerName || 'Mehmon', el('br'), phone),
    el('td', {}, o.address, o.note ? [el('br'), el('span', { className: 'muted' }, o.note)] : null),
    el('td', {}, lines((o.items || []).map(i => `${i.name} × ${i.qty}`))),
    el('td', {}, el('b', {}, fmt(o.total))),
    el('td', {}, select),
    el('td', {}, el('button', { className: 'save' }, 'Saqlash')),
  );
}

async function load({ silent = false } = {}) {
  if (loading || !mode) return;
  loading = true;
  if (!silent) setMessage('Yuklanmoqda…');
  try {
    const q = filterEl.value ? '?status=' + encodeURIComponent(filterEl.value) : '';
    const data = await request('/api/admin/orders' + q);
    if (mode === 'key') sessionStorage.setItem(KEY_STORAGE, keyEl.value.trim());
    count.textContent = data.length + ' ta buyurtma';
    tbody.replaceChildren(...(data.length ? data.map(row) : [el('tr', {}, el('td', { colspan: '8' }, 'Hozircha buyurtmalar yo‘q.'))]));
    setMessage('Ma’lumotlar yangilandi: ' + new Date().toLocaleTimeString('uz-UZ'), 'success');
    startAuto();
  } catch (e) {
    if (!(await handleAuthFailure(e))) setMessage(e.message === 'Failed to fetch' ? 'Server bilan aloqa yo‘q.' : e.message, 'error');
  } finally { loading = false; }
}

function startAuto() { if (!timer) timer = setInterval(() => { if (!document.hidden && !tbody.querySelector('select:focus')) load({ silent: true }); }, AUTO_REFRESH_MS); }
function stopAuto() { clearInterval(timer); timer = null; }

function renderAuth(email) {
  loginForm.hidden = !supabase || mode !== null;
  sessionBox.hidden = mode === null;
  keyBox.hidden = mode === 'session';
  if (!supabase || mode === 'key') keyBox.open = true;
  whoEl.textContent = mode === 'session' ? `Kirgan: ${email || 'admin'}` : mode === 'key' ? 'Kirgan: admin kaliti (zaxira)' : '';
}

/** Supabase sessiyasini backend'da tekshiradi: faqat staff jadvalidagi faol admin o'tadi. */
async function enterSession() {
  mode = 'session';
  try {
    const me = await request('/api/admin/me');
    renderAuth(me.email);
    await load();
  } catch (e) {
    if (!(await handleAuthFailure(e))) {
      mode = null; renderAuth();
      setMessage(e.message === 'Failed to fetch' ? 'Server bilan aloqa yo‘q.' : e.message, 'error');
    }
  }
}

loginForm.addEventListener('submit', async e => {
  e.preventDefault();
  if (!supabase) return;
  loginBtn.disabled = true;
  setMessage('Tekshirilmoqda…');
  try {
    const { error } = await supabase.auth.signInWithPassword({ email: emailEl.value.trim(), password: passEl.value });
    if (error) { setMessage(error.status === 429 ? 'Juda ko‘p urinish. Birozdan so‘ng qayta urinib ko‘ring.' : 'Email yoki parol noto‘g‘ri.', 'error'); return; }
    await enterSession();
  } catch { setMessage('Kirish xizmati bilan aloqa yo‘q.', 'error'); }
  finally { passEl.value = ''; loginBtn.disabled = false; }
});

$('#logout').addEventListener('click', async () => {
  stopAuto();
  if (mode === 'session') await supabase?.auth.signOut().catch(() => {});
  if (mode === 'key') { sessionStorage.removeItem(KEY_STORAGE); keyEl.value = ''; }
  mode = null;
  renderAuth();
  clearOrders();
  setMessage('Tizimdan chiqildi.');
});

async function useKey() {
  if (!keyEl.value.trim()) { setMessage('Admin kalitini kiriting.', 'error'); return; }
  mode = 'key';
  renderAuth();
  await load();
}

tbody.addEventListener('click', async e => {
  const btn = e.target.closest('.save');
  if (!btn) return;
  const tr = btn.closest('tr');
  btn.disabled = true;
  try {
    const d = await request('/api/admin/orders/' + encodeURIComponent(tr.dataset.id), {
      method: 'PATCH', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ status: tr.querySelector('select').value }),
    });
    setMessage(`${d.order.id} holati saqlandi: ${d.order.status}`, 'success');
  } catch (err) {
    if (!(await handleAuthFailure(err))) setMessage(err.message, 'error');
  } finally { btn.disabled = false; }
});

$('#load').addEventListener('click', () => useKey());
$('#refresh').addEventListener('click', () => load());
filterEl.addEventListener('change', () => load());
keyEl.addEventListener('keydown', e => { if (e.key === 'Enter') useKey(); });

// --- Ishga tushish ---
if (authConfigured && !authSafe) {
  setMessage('Xavfsizlik: VITE_SUPABASE_PUBLISHABLE_KEY publishable kalit emas. Email orqali kirish o‘chirildi.', 'error');
}
renderAuth();
(async () => {
  if (supabase) {
    supabase.auth.onAuthStateChange(event => {
      if (event === 'SIGNED_OUT' && mode === 'session') { mode = null; stopAuto(); renderAuth(); clearOrders(); }
    });
    const { data } = await supabase.auth.getSession();
    if (data.session) return enterSession();
  }
  if (keyEl.value) return useKey();
})().catch(() => setMessage('Panelni ishga tushirishda xatolik.', 'error'));
