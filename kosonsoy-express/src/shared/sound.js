// Mijoz bildirishnoma ovozi (WebAudio — tashqi fayl yo'q). Brauzerlar foydalanuvchi sahifaga tegmaguncha ovozni bloklaydi,
// shuning uchun AudioContext birinchi bosishda "ochiladi"; undan oldin kelgan xabar ovozsiz (yozuv bilan) ko'rinadi.
const KEY = 'ke-sound';
let ctx = null;

export const isSoundOn = () => localStorage.getItem(KEY) !== '0';
export const setSoundOn = on => localStorage.setItem(KEY, on ? '1' : '0');

function unlock() {
  const C = window.AudioContext || window.webkitAudioContext;
  if (!C) return;
  if (!ctx) ctx = new C();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}
/** Bir marta chaqiriladi; telefon qulflanib ochilganda kontekst yana to'xtashi mumkin — har bosishda tiklanadi. */
export function armSound() {
  const ev = ['pointerdown', 'touchend', 'keydown'];
  ev.forEach(e => document.addEventListener(e, unlock, { passive: true }));
  return () => ev.forEach(e => document.removeEventListener(e, unlock));
}

/** Qisqa ikki notali signal. Ovoz chalingan bo'lsa true. */
export function playChime() {
  if (!isSoundOn()) return false;
  navigator.vibrate?.(120);
  if (!ctx || ctx.state !== 'running') return false; // autoplay bloklangan: kechikkan ovoz chalinmaydi
  const t0 = ctx.currentTime;
  [[784, 0], [1175, 0.14]].forEach(([f, dt]) => {
    const o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.value = f; o.connect(g); g.connect(ctx.destination);
    g.gain.setValueAtTime(0.0001, t0 + dt); g.gain.exponentialRampToValueAtTime(0.22, t0 + dt + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t0 + dt + 0.45);
    o.start(t0 + dt); o.stop(t0 + dt + 0.47);
  });
  return true;
}
/** Sozlamada yoqilganda namuna (bosish ichida chaqiriladi). */
export async function previewChime() { unlock(); try { await ctx?.resume(); } catch { /* bloklangan */ } return playChime(); }
