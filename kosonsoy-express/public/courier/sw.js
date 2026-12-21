// Kosonsoy Express — kuryer PWA service worker: ilova qobig'ini keshlash (offline ochilishi) va push bildirishnomalar.
// API so'rovlari HECH QACHON keshlanmaydi.
const CACHE = 'ke-courier-v2';
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(['/courier/', '/courier/manifest.webmanifest', '/courier/icon.svg', '/brand-logo-transparent.png']))); self.skipWaiting(); });
self.addEventListener('activate', e => { e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('ke-courier-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).catch(() => caches.match('/courier/'))); return; }
  if (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/courier/')) {
    e.respondWith(caches.match(e.request).then(hit => hit || fetch(e.request).then(r => { if (r.ok) { const copy = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copy)); } return r; })));
  }
});
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { d = { title: 'Kosonsoy Express', body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Kosonsoy Express', { body: d.body, icon: '/courier/icon.svg', badge: '/courier/icon.svg', tag: d.orderId || 'ke', renotify: true, requireInteraction: true, vibrate: [300, 150, 300], data: { url: d.url || '/courier/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => { const w = list.find(c => c.url.includes('/courier/')); return w ? w.focus() : clients.openWindow(e.notification.data?.url || '/courier/'); }));
});
