// Kosonsoy Express — admin panel.
// Barcha foydalanuvchi ma'lumotlari DOM'ga textContent orqali yoziladi (XSS'dan himoya).
const API = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
const STATUSES = ['Qabul qilindi', 'Tayyorlanmoqda', 'Kuryerga topshirildi', 'Yetkazildi', 'Bekor qilindi'];
const KEY_STORAGE = 'ke-admin-key';
const AUTO_REFRESH_MS = 30000;

const $ = s => document.querySelector(s);
const keyEl = $('#key'), msg = $('#message'), tbody = $('#orders'), count = $('#count'), filterEl = $('#filter');
const fmt = n => new Intl.NumberFormat('uz-UZ').format(n) + ' so‘m';
let timer = null, loading = false;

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

async function request(path, options = {}) {
  const r = await fetch(API + path, { ...options, headers: { 'x-admin-key': keyEl.value.trim(), ...(options.headers || {}) } });
  const data = await r.json().catch(() => ({}));
  if (r.status === 401) { sessionStorage.removeItem(KEY_STORAGE); stopAuto(); }
  if (!r.ok) throw new Error(data.error || `Server xatosi (${r.status})`);
  return data;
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
  if (loading) return;
  if (!keyEl.value.trim()) { setMessage('Admin kalitini kiriting.', 'error'); return; }
  loading = true;
  if (!silent) setMessage('Yuklanmoqda…');
  try {
    const q = filterEl.value ? '?status=' + encodeURIComponent(filterEl.value) : '';
    const data = await request('/api/admin/orders' + q);
    sessionStorage.setItem(KEY_STORAGE, keyEl.value.trim());
    count.textContent = data.length + ' ta buyurtma';
    tbody.replaceChildren(...(data.length ? data.map(row) : [el('tr', {}, el('td', { colspan: '8' }, 'Hozircha buyurtmalar yo‘q.'))]));
    setMessage('Ma’lumotlar yangilandi: ' + new Date().toLocaleTimeString('uz-UZ'), 'success');
    startAuto();
  } catch (e) {
    setMessage(e.message === 'Failed to fetch' ? 'Server bilan aloqa yo‘q.' : e.message, 'error');
  } finally { loading = false; }
}

function startAuto() { if (!timer) timer = setInterval(() => { if (!document.hidden && !tbody.querySelector('select:focus')) load({ silent: true }); }, AUTO_REFRESH_MS); }
function stopAuto() { clearInterval(timer); timer = null; }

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
  } catch (err) { setMessage(err.message, 'error'); }
  finally { btn.disabled = false; }
});

$('#load').addEventListener('click', () => load());
$('#refresh').addEventListener('click', () => load());
filterEl.addEventListener('change', () => load());
keyEl.addEventListener('keydown', e => { if (e.key === 'Enter') load(); });
if (keyEl.value) load();
