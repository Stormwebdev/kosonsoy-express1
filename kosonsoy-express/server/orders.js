import { randomInt, randomUUID } from 'node:crypto';
import { S, STATUSES } from './statuses.js';
import { inBbox, isLatLng } from './geo.js';

export { STATUSES };
export const PAYMENT_METHODS = ['cash', 'payme'];
const MAX_LINES = 30;
const MAX_QTY = 50;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ID_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'; // 0/O, 1/I kabi chalkash belgilarsiz

export class ValidationError extends Error {}

export const isUuid = value => typeof value === 'string' && UUID_RE.test(value);

export function newOrderNumber() {
  let s = 'KE-';
  for (let i = 0; i < 7; i++) s += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
  return s;
}
export const newPin = () => String(randomInt(0, 10000)).padStart(4, '0');

export const text = (value, max) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);

/** Normalizes an Uzbek phone number to +998XXXXXXXXX; returns null if invalid. */
export function normalizePhone(value) {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length === 9) return '+998' + digits;
  if (digits.length === 12 && digits.startsWith('998')) return '+' + digits;
  return null;
}

/**
 * Mijoz kiritgan ma'lumotlarni tekshiradi va buyurtma yaratadi.
 * Narx va nomlar FAQAT serverdagi katalogdan (productsById) olinadi; mijoz yuborgan narx e'tiborga olinmaydi.
 * @param {object} input
 * @param {{ productsById: Map<number, object>, bbox: object, paymentMethods: string[] }} ctx
 */
export function buildOrder(input, { productsById, bbox, paymentMethods = ['cash'] }) {
  if (!input || typeof input !== 'object') throw new ValidationError('So‘rov formati noto‘g‘ri.');
  if (!Array.isArray(input.items) || input.items.length < 1) throw new ValidationError('Savat bo‘sh bo‘lmasligi kerak.');
  if (input.items.length > MAX_LINES) throw new ValidationError('Savatda juda ko‘p mahsulot bor.');

  const merged = new Map();
  for (const raw of input.items) {
    const id = Number(raw?.id), qty = Number(raw?.qty);
    const product = productsById.get(id);
    if (!product) throw new ValidationError('Savatdagi mahsulot topilmadi. Savatni yangilang.');
    if (!product.isAvailable) throw new ValidationError(`“${product.name}” hozircha mavjud emas. Uni savatdan olib tashlang.`);
    if (!Number.isInteger(qty) || qty < 1 || qty > MAX_QTY) throw new ValidationError('Mahsulot miqdori noto‘g‘ri.');
    merged.set(id, (merged.get(id) || 0) + qty);
  }
  const items = [...merged].map(([id, qty]) => {
    if (qty > MAX_QTY) throw new ValidationError('Mahsulot miqdori noto‘g‘ri.');
    const p = productsById.get(id);
    return { id, name: p.name, price: p.price, qty, restaurantId: p.restaurantId };
  });

  const address = text(input.address, 500);
  if (address.length < 6) throw new ValidationError('Yetkazib berish manzilini to‘liq kiriting.');
  const phone = normalizePhone(input.phone);
  if (!phone) throw new ValidationError('Telefon raqamini to‘g‘ri kiriting (masalan: +998 90 123 45 67).');
  const paymentMethod = input.paymentMethod ?? 'cash';
  if (!paymentMethods.includes(paymentMethod)) throw new ValidationError('Bu to‘lov usuli hozircha mavjud emas.');

  let lat = null, lng = null;
  if (input.location != null) {
    lat = Number(input.location.lat); lng = Number(input.location.lng);
    if (!isLatLng(lat, lng)) throw new ValidationError('Xaritadagi nuqta noto‘g‘ri.');
    if (!inBbox(bbox, lat, lng)) throw new ValidationError('Bu manzil yetkazib berish hududidan tashqarida (Kosonsoy tumani).');
  }

  return {
    id: newOrderNumber(),
    publicId: randomUUID(),
    status: S.NEW,
    customerName: text(input.customerName, 100) || 'Mehmon',
    phone,
    address,
    note: text(input.note, 500),
    paymentMethod,
    paymentStatus: paymentMethod === 'cash' ? 'not_required' : 'pending',
    items,
    total: items.reduce((sum, i) => sum + i.price * i.qty, 0),
    currency: 'UZS',
    deliveryLat: lat,
    deliveryLng: lng,
    deliveryPin: newPin(),
  };
}

/** Mijozning o'z buyurtmasi (maxfiy publicId orqali). PIN faqat mijozga ko'rsatiladi. */
export const publicView = o => ({
  id: o.id, publicId: o.publicId, status: o.status, createdAt: o.createdAt, updatedAt: o.updatedAt,
  address: o.address, items: o.items, total: o.total, currency: o.currency,
  paymentMethod: o.paymentMethod, paymentStatus: o.paymentStatus,
  location: o.deliveryLat != null ? { lat: o.deliveryLat, lng: o.deliveryLng } : null,
  deliveryPin: o.status === S.DELIVERED || o.status === S.CANCELLED ? null : o.deliveryPin ?? null,
  deliveredAt: o.deliveredAt ?? null,
});
