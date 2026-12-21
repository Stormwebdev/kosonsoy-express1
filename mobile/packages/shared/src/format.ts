export const money = (n?: number | null) => String(Math.round(n || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ') + ' so‘m';
const p2 = (n: number) => String(n).padStart(2, '0');
export const fmtDate = (d?: string | Date | null) => { if (!d) return ''; const x = new Date(d); return `${p2(x.getDate())}.${p2(x.getMonth() + 1)} ${p2(x.getHours())}:${p2(x.getMinutes())}`; };
export const fmtTime = (d: string | Date | number) => { const x = new Date(d); return `${p2(x.getHours())}:${p2(x.getMinutes())}`; };
export const ago = (sec: number | null) => sec == null ? 'GPS yo‘q' : sec < 60 ? `${sec} soniya oldin` : sec < 3600 ? `${Math.round(sec / 60)} daqiqa oldin` : `${Math.round(sec / 3600)} soat oldin`;
export const VEHICLES: Record<string, string> = { foot: 'Piyoda', bicycle: 'Velosiped', scooter: 'Skuter', motorcycle: 'Mototsikl', car: 'Avtomobil' };
