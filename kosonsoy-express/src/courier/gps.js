// Kuryer GPS kuzatuvi. Kuryer "GPS'ni yoqish" tugmasini bosgandan keyin va faqat ish paytida ishlaydi:
//   'order' rejimi — qabul qilingan buyurtma davomida tez-tez (5–15 s), ekran yoniq ushlanadi;
//   'idle' rejimi  — buyurtma yo'q, lekin kuryer online: kamroq (20–45 s), admin eng yaqin kuryerni topishi uchun.
// Offline bo'lganda yoki GPS o'chirilganda butunlay to'xtaydi.
// Brauzer cheklovi: ilova fonga o'tsa yoki ekran o'chsa, brauzer GPS'ni to'xtatadi.
const QUEUE_KEY = 'ke-gps-queue';
const RULES = { order: { min: 5000, move: 25, max: 15_000 }, idle: { min: 20_000, move: 50, max: 45_000 } };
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
  let watchId = null, wakeLock = null, lastSent = null, flushing = false, timer = null, mode = 'idle';
  let state = { active: false, denied: false, unsupported: false, error: '', lastFix: null, lastSentAt: null, queued: 0, wakeLock: false };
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
      emit({ lastSentAt: new Date(), error: r?.live === false ? 'Siz offline holatdasiz — joylashuv yuborilmaydi' : '' });
    } catch (e) {
      saveQueue(q); // internet yo'q — keyinroq qayta yuboriladi
      emit({ error: e.status === 0 ? 'Internet yo‘q — nuqtalar saqlanmoqda' : e.message });
    } finally { flushing = false; }
  }

  function onPos(pos) {
    if (!state.active) return;
    const p = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: Math.round(pos.coords.accuracy), heading: pos.coords.heading, speed: pos.coords.speed, recordedAt: new Date(pos.timestamp).toISOString() };
    emit({ lastFix: p, error: '' });
    if (p.accuracy > 500) return;
    const rule = RULES[mode], since = lastSent ? Date.now() - lastSent.t : Infinity;
    const due = since >= rule.max || (since >= rule.min && dist(lastSent, p) >= rule.move);
    if (!due) return;
    lastSent = { ...p, t: Date.now() };
    saveQueue(mode === 'order' ? [...loadQueue(), p] : [p]); // bo'sh paytda tarix yig'ilmaydi
    flush();
  }
  function onErr(err) {
    if (err.code === 1) {
      api.stop();
      emit({ denied: true, error: 'Brauzer joylashuvni bloklagan. Manzil qatoridagi 🔒 belgisi → Ruxsatlar → Joylashuv → “Ruxsat berish”, so‘ng tugmani qayta bosing.' });
      return;
    }
    emit({ error: err.code === 3 ? 'GPS signali kutilmoqda…' : 'Joylashuvni aniqlab bo‘lmadi. Telefonda GPS (Joylashuv) yoniqligini tekshiring.' });
  }
  /** Joyida turgan telefonda watchPosition jim qoladi — nuqta eskirmasligi uchun o'zimiz so'raymiz. */
  function tick() {
    flush();
    if (!lastSent || Date.now() - lastSent.t >= RULES[mode].max - 1000) navigator.geolocation.getCurrentPosition(onPos, () => {}, { enableHighAccuracy: true, maximumAge: 10_000, timeout: 12_000 });
  }
  async function lockScreen() {
    if (mode !== 'order' || wakeLock) return;
    try {
      if ('wakeLock' in navigator && document.visibilityState === 'visible') {
        wakeLock = await navigator.wakeLock.request('screen');
        emit({ wakeLock: true });
        wakeLock.addEventListener('release', () => { wakeLock = null; emit({ wakeLock: false }); });
        if (!state.active || mode !== 'order') wakeLock.release().catch(() => {});
      }
    } catch { emit({ wakeLock: false }); }
  }
  const onVisible = () => { if (state.active && document.visibilityState === 'visible') { lockScreen(); tick(); } };

  const api = {
    /** 'order' | 'idle' — faol buyurtma bor-yo'qligiga qarab */
    setMode(m) {
      if (m === mode) return;
      mode = m; lastSent = null;
      if (!state.active) return;
      if (m === 'order') lockScreen(); else wakeLock?.release().catch(() => {});
      tick();
    },
    start() {
      if (state.active) return;
      if (!navigator.geolocation) { emit({ unsupported: true, error: 'Bu brauzer GPS’ni qo‘llab-quvvatlamaydi. Chrome’da ochib ko‘ring.' }); return; }
      emit({ active: true, denied: false, error: '', lastFix: null, lastSentAt: null });
      watchId = navigator.geolocation.watchPosition(onPos, onErr, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
      lockScreen();
      document.addEventListener('visibilitychange', onVisible);
      window.addEventListener('online', flush);
      timer = setInterval(tick, 15000);
    },
    stop() {
      if (!state.active) return;
      if (watchId != null) navigator.geolocation.clearWatch(watchId);
      watchId = null; lastSent = null;
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('online', flush);
      wakeLock?.release().catch(() => {}); wakeLock = null;
      localStorage.removeItem(QUEUE_KEY);
      emit({ active: false, error: '', lastFix: null, wakeLock: false, queued: 0 });
    },
    get state() { return state; },
  };
  return api;
}

/** Yangi buyurtma signali: ovoz + tebranish (ilova ochiq bo'lganda). */
export function alertNewOrder() {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.25, 0.5].forEach(t => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 880; o.connect(g); g.connect(ctx.destination); g.gain.setValueAtTime(0.25, ctx.currentTime + t); o.start(ctx.currentTime + t); o.stop(ctx.currentTime + t + 0.15); });
  } catch { /* ovoz bloklangan bo'lishi mumkin */ }
  navigator.vibrate?.([300, 150, 300]);
}
