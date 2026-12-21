// Admin: real vaqt hodisalari (SSE, fetch-stream orqali — Authorization header bilan), yangi buyurtma ovozi va "YANGI" belgisi.
import { useCallback, useEffect, useRef, useState } from 'react';
import { API } from '../shared/api.js';

const SEEN_KEY = 'ke-admin-seen';        // admin ochgan buyurtmalar (YANGI belgisi yo'qoladi)
const ALERTED_KEY = 'ke-admin-alerted';  // ovoz chalingan buyurtmalar (takroriy ovoz yo'q)
const SOUND_KEY = 'ke-admin-sound';
const readSet = (store, k) => { try { return new Set(JSON.parse(store.getItem(k) || '[]')); } catch { return new Set(); } };
const saveSet = (store, k, set) => store.setItem(k, JSON.stringify([...set].slice(-500)));

/** Yangi buyurtma signali: 3 notali qo'ng'iroq (WebAudio — tashqi fayl yo'q). */
function chime(ctx) {
  const t0 = ctx.currentTime;
  [[880, 0], [1175, 0.18], [1568, 0.36]].forEach(([f, dt]) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(0.35, t0 + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.32);
    o.start(t0 + dt); o.stop(t0 + dt + 0.34);
  });
}

/**
 * @param {() => Promise<object>} getHeaders  joriy admin sarlavhalari (Bearer yoki x-admin-key)
 * @param {boolean} active  admin tizimga kirganmi
 */
export function useAdminRealtime(getHeaders, active) {
  const [connected, setConnected] = useState(false);
  const [version, setVersion] = useState(0);          // har hodisada oshadi → ro'yxatlar qayta yuklanadi
  const [seen, setSeen] = useState(() => readSet(localStorage, SEEN_KEY));
  const [soundOn, setSoundOn] = useState(() => localStorage.getItem(SOUND_KEY) === '1');
  const [audioBlocked, setAudioBlocked] = useState(false);
  const ctxRef = useRef(null);
  const courierCb = useRef(null); // Jonli xarita: kuryer koordinatasi/GPS holati (ro'yxatlarni qayta yuklamaydi)
  const alerted = useRef(readSet(sessionStorage, ALERTED_KEY));

  const ensureCtx = useCallback(() => {
    if (!ctxRef.current) { const C = window.AudioContext || window.webkitAudioContext; if (C) ctxRef.current = new C(); }
    return ctxRef.current;
  }, []);

  /** Yangi buyurtma uchun ovoz — har bir buyurtma ID uchun faqat bir marta. */
  const alertNew = useCallback(id => {
    if (alerted.current.has(id)) return;
    alerted.current.add(id); saveSet(sessionStorage, ALERTED_KEY, alerted.current);
    if (!soundOn) return;
    const ctx = ensureCtx();
    if (!ctx) return;
    if (ctx.state === 'suspended') { ctx.resume().then(() => chime(ctx)).catch(() => setAudioBlocked(true)); if (ctx.state === 'suspended') setAudioBlocked(true); return; }
    chime(ctx);
  }, [soundOn, ensureCtx]);

  const enableSound = useCallback(async () => {
    const ctx = ensureCtx();
    try { await ctx?.resume(); chime(ctx); localStorage.setItem(SOUND_KEY, '1'); setSoundOn(true); setAudioBlocked(false); } catch { setAudioBlocked(true); }
  }, [ensureCtx]);
  const disableSound = useCallback(() => { localStorage.setItem(SOUND_KEY, '0'); setSoundOn(false); }, []);

  // Brauzer avtomatik ovozni bloklasa — birinchi bosishda AudioContext qayta yoqiladi
  useEffect(() => {
    if (!soundOn) return undefined;
    const resume = () => { ctxRef.current?.resume().then(() => setAudioBlocked(false)).catch(() => {}); };
    document.addEventListener('pointerdown', resume);
    return () => document.removeEventListener('pointerdown', resume);
  }, [soundOn]);

  // SSE ulanishi (uzilsa 3–15 s dan keyin qayta ulanadi)
  useEffect(() => {
    if (!active) return undefined;
    let stop = false, ctrl = null, delay = 3000;
    (async () => {
      while (!stop) {
        try {
          ctrl = new AbortController();
          const r = await fetch(API + '/api/admin/stream', { headers: await getHeaders(), signal: ctrl.signal });
          if (!r.ok) throw new Error('stream ' + r.status);
          setConnected(true); delay = 3000;
          const reader = r.body.getReader(), dec = new TextDecoder(); let buf = '';
          for (;;) {
            const { value, done } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i;
            while ((i = buf.indexOf('\n\n')) >= 0) {
              const chunk = buf.slice(0, i); buf = buf.slice(i + 2);
              const line = chunk.split('\n').find(l => l.startsWith('data: '));
              if (!line) continue;
              const ev = JSON.parse(line.slice(6));
              if (ev.type === 'courier.gps') { courierCb.current?.(ev.courier); continue; }
              if (ev.type === 'order.created' && ev.order?.id) alertNew(ev.order.id);
              setVersion(v => v + 1);
            }
          }
        } catch { /* uzildi */ }
        setConnected(false);
        if (stop) break;
        await new Promise(r => setTimeout(r, delay));
        delay = Math.min(delay * 1.5, 15000);
      }
    })();
    return () => { stop = true; ctrl?.abort(); };
  }, [active, getHeaders, alertNew]);

  /** Ovozsiz "xabar berilgan" deb belgilash (sahifa ochilgandagi mavjud buyurtmalar uchun). */
  const markAlerted = useCallback(id => { alerted.current.add(id); saveSet(sessionStorage, ALERTED_KEY, alerted.current); }, []);
  const markSeen = useCallback(id => setSeen(s => { if (s.has(id)) return s; const n = new Set(s); n.add(id); saveSet(localStorage, SEEN_KEY, n); return n; }), []);
  /** Yangi = hali hech kim ishlov bermagan ("Qabul qilindi") va admin ochmagan buyurtma. */
  const isNew = useCallback(o => o.status === 'Qabul qilindi' && !seen.has(o.id), [seen]);

  return { connected, courierCb, version, isNew, markSeen, alertNew, markAlerted, soundOn, audioBlocked, enableSound, disableSound };
}
