// Kosonsoy Express — mijoz sayti service worker: faqat push bildirishnomalar (sahifalar keshlanmaydi).
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { d = { title: 'Kosonsoy Express', body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Kosonsoy Express', { body: d.body, icon: '/brand-logo.png', tag: d.orderId || 'ke', data: { url: d.url || '/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then(list => { const w = list.find(c => new URL(c.url).pathname === '/'); return w ? w.focus() : clients.openWindow(e.notification.data?.url || '/'); }));
});
