// Kosonsoy Express — mijoz sayti service worker: faqat push bildirishnomalar (sahifalar keshlanmaydi).
const windows = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(l => l.filter(c => new URL(c.url).pathname === '/'));
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()));
self.addEventListener('push', e => {
  let d = {}; try { d = e.data.json(); } catch { d = { title: 'Kosonsoy Express', body: e.data?.text() }; }
  e.waitUntil((async () => {
    const open = await windows();
    open.forEach(c => c.postMessage({ type: 'notification' })); // ochiq sahifa ro'yxatni darhol yangilaydi
    const visible = open.some(c => c.visibilityState === 'visible'); // sahifa ko'rinib tursa, ovozni sahifaning o'zi chaladi
    await self.registration.showNotification(d.title || 'Kosonsoy Express', { body: d.body, icon: '/brand-logo.png', tag: d.orderId || 'ke', renotify: !visible, silent: visible, data: { url: d.url || '/' } });
  })());
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = e.notification.data?.url || '/';
  e.waitUntil(windows().then(([w]) => { if (!w) return self.clients.openWindow(url); w.postMessage({ type: 'open', url }); return w.focus(); }));
});
