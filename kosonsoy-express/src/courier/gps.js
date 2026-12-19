// Kuryer GPS kuzatuvi: FAQAT faol (qabul qilingan) buyurtma paytida ishlaydi.
// Brauzer cheklovi: ilova fonga o'tsa yoki ekran o'chsa, GPS to'xtaydi — shuning uchun Wake Lock bilan ekran yoniq ushlanadi.
const QUEUE_KEY = 'ke-gps-queue';
const MIN_INTERVAL_MS = 5000;
const MIN_MOVE_M = 25;
const MAX_AGE_MS = 10 * 60_000;

function dist(a, b) {
  const R = 6371000, r = Math.PI / 180;
  const x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lng - a.lng) * r / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}

/**
 * @param {{ send:(points:object[])=>Promise<object>, onState:(s:object)=>void }} o
 */
export function createTracker({ send, onState }) {
  let watchId = null, wakeLock = null, lastSent = null, flushing = false, timer = null;
  let state = { active: false, error: '', lastFix: null, lastSentAt: null, queued: 0, wakeLock: false };
  const emit = patch => { state = { ...state, ...patch }; onState(state); };
  const loadQueue = () => { try { return JSON.parse(localStorage.getItem(QUEUE_KEY)) || []; } catch { return []; } };
  const saveQueue = q => { localStorage.setItem(QUEUE_KEY, JSON.stringify(q.slice(-30))); emit({ queued: Math.min(q.length, 30) }); };

  async function flush() {
    if (flushing) return;
    const q = loadQueue().filter(p => Date.now() - Date.parse(p.recordedAt) < MAX_AGE_MS);
    if (!q.length) { saveQueue([]); return; }
    flushing = true;
    try {
      const r = await send(q.slice(-30));
      saveQueue([]);
      emit({ lastSentAt: new Date(), error: r?.tracking === false ? 'Faol buyurtma yo‘q — GPS yuborilmaydi' : '' });
    } catch (e) {
      saveQueue(q); // internet yo'q — keyinroq qayta yuboriladi
      emit({ error: e.status === 0 ? 'Internet yo‘q — nuqtalar saqlanmoqda' : e.message });
    } finally { flushing = false; }
  }

  function onPos(pos) {
    const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy), heading: pos.coords.heading, speed: pos.coords.speed, recordedAt: new Date(pos.timestamp).toISOString() };
    emit({ lastFix: p, error: '' });
    if (p.accuracy > 500) return;
    const due = !lastSent || Date.now() - lastSent.t >= MIN_INTERVAL_MS * 3 || (Date.now() - lastSent.t >= MIN_INTERVAL_MS && dist(lastSent, p) >= MIN_MOVE_M);
    if (!due) return;
    lastSent = { ...p, t: Date.now() };
    saveQueue([...loadQueue(), p]);
    flush();
  }
  function onErr(err) {
    emit({ error: err.code === 1 ? 'GPS ruxsati berilmagan. Brauzer sozlamalarida joylashuvga ruxsat bering.' : err.code === 3 ? 'GPS signali kutilmoqda…' : 'Joylashuvni aniqlab bo‘lmadi' });
  }
  async function lockScreen() {
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
        emit({ wakeLock: true });
        wakeLock.addEventListener('release', () => emit({ wakeLock: false }));
      }
    } catch { emit({ wakeLock: false }); }
  }
  const onVisible = () => { if (state.active && document.visibilityState === 'visible') { lockScreen(); flush(); } };

  return {
    start() {
      if (state.active) return;
      if (!navigator.geolocation) { emit({ error: 'Bu brauzer GPS ni qo‘llab-quvvatlamaydi' }); return; }
      emit({ active: true, error: '' });
      watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
      lockScreen();
      document.addEventListener('visibilitychange', onVisible);
      window.addEventListener('online', flush);
      timer = setInterval(flush, 15000);
    },
    stop() {
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      watchId = null; lastSent = null;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', flush);
      wakeLock?.release().catch(() => {}); wakeLock = null;
      localStorage.removeItem(QUEUE_KEY);
      emit({ active: false, wakeLock: false, queued: 0 });
    },
    get state() { return state; },
  };
}

/** Yangi buyurtma signali: ovoz + tebranish (ilova ochiq bo'lganda). */
export function alertNewOrder() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach(t => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0.25, ctx.currentTime + t); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.15); });
  } catch { /* ovoz bloklangan bo'lishi mumkin */ }
  navigator.vibrate?.([300, 150, 300]);
}
