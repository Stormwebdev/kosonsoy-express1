// Buyurtma holatlari va ularni kim o'zgartira olishi — yagona manba (DB CHECK bilan mos).
export const S = Object.freeze({
  NEW: 'Qabul qilindi',
  PREPARING: 'Tayyorlanmoqda',
  ASSIGNED: 'Kuryerga biriktirildi',
  ACCEPTED: 'Kuryer qabul qildi',
  DEPARTED: 'Kuryer yo‘lga chiqdi',
  ARRIVING: 'Yetkazilmoqda',
  DELIVERED: 'Yetkazildi',
  CANCELLED: 'Bekor qilindi',
  LEGACY_HANDED: 'Kuryerga topshirildi', // eski buyurtmalar uchun, yangi kod yozmaydi
});

export const STATUSES = [S.NEW, S.PREPARING, S.ASSIGNED, S.ACCEPTED, S.DEPARTED, S.ARRIVING, S.DELIVERED, S.CANCELLED];
export const ALL_DB_STATUSES = [...STATUSES, S.LEGACY_HANDED];
export const FINAL = new Set([S.DELIVERED, S.CANCELLED]);
/** Kuryer jarayoni ichidagi holatlar — ularni faqat kuryer amallari o'zgartiradi. */
export const COURIER_FLOW = new Set([S.ASSIGNED, S.ACCEPTED, S.DEPARTED, S.ARRIVING]);
/** Mijoz kuryer joylashuvini faqat shu holatlarda ko'radi. */
export const CUSTOMER_TRACKING = new Set([S.DEPARTED, S.ARRIVING]);
/** Kuryer GPS yuborishi mumkin bo'lgan holatlar (qabul qilgandan keyin). */
export const GPS_ACTIVE = new Set([S.ACCEPTED, S.DEPARTED, S.ARRIVING]);
/** Admin kuryer biriktira oladigan holatlar. */
export const ASSIGNABLE = new Set([S.NEW, S.PREPARING]);

/**
 * Admin qo'lda o'rnatishi mumkin bo'lgan holat o'tishlari.
 * Kuryer bosqichlari (biriktirildi → … → yetkazildi) bu yerda yo'q: ular faqat biriktirish/kuryer amallari orqali.
 */
export function adminCanSet(from, to, { hasActiveAssignment }) {
  if (from === to) return false;
  if (FINAL.has(from)) return false;
  if (to === S.CANCELLED) return true;
  if (to === S.PREPARING) return from === S.NEW;
  if (to === S.NEW) return from === S.PREPARING;
  // Kuryersiz (qo'lda) yetkazilgan buyurtma: faol biriktirish bo'lmasa
  if (to === S.DELIVERED) return !hasActiveAssignment && (from === S.NEW || from === S.PREPARING || from === S.LEGACY_HANDED);
  return false;
}

/** Mijozga ko'rsatiladigan bildirishnoma matnlari. */
export const CUSTOMER_MESSAGES = {
  [S.NEW]: 'Buyurtmangiz qabul qilindi.',
  [S.PREPARING]: 'Buyurtmangiz tayyorlanmoqda.',
  [S.ACCEPTED]: 'Buyurtmangiz kuryerga topshirildi.',
  [S.DEPARTED]: 'Kuryer yo‘lga chiqdi. Uni xaritada kuzatishingiz mumkin.',
  [S.ARRIVING]: 'Kuryer manzilingizga yaqinlashmoqda.',
  [S.DELIVERED]: 'Buyurtmangiz yetkazib berildi. Xaridingiz uchun rahmat!',
  [S.CANCELLED]: 'Buyurtmangiz bekor qilindi.',
};
