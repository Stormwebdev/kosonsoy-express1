export const FLOW = ['Qabul qilindi', 'Tayyorlanmoqda', 'Kuryerga biriktirildi', 'Kuryer qabul qildi', 'Kuryer yo‘lga chiqdi', 'Yetkazilmoqda', 'Yetkazildi'];
export const ALL_STATUSES = [...FLOW, 'Bekor qilindi', 'Kuryerga topshirildi'];
export const FINAL = new Set(['Yetkazildi', 'Bekor qilindi']);
export const EN_ROUTE = new Set(['Kuryer yo‘lga chiqdi', 'Yetkazilmoqda']);
export const STATUS_ICON: Record<string, string> = { 'Qabul qilindi': 'receipt', 'Tayyorlanmoqda': 'restaurant', 'Kuryerga biriktirildi': 'person', 'Kuryer qabul qildi': 'thumbs-up', 'Kuryer yo‘lga chiqdi': 'bicycle', 'Yetkazilmoqda': 'location', 'Yetkazildi': 'home' };
export type Tone = 'ok' | 'bad' | 'warn' | 'info' | 'mute';
export const statusTone = (s: string): Tone => s === 'Yetkazildi' ? 'ok' : s === 'Bekor qilindi' ? 'bad' : s === 'Qabul qilindi' ? 'warn' : 'info';
