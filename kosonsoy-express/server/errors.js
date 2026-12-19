/** Foydalanuvchiga ko'rsatiladigan xato (HTTP status bilan). */
export class HttpError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}
export const bad = (msg, code) => new HttpError(400, msg, code);
export const notFound = (msg = 'Topilmadi.') => new HttpError(404, msg);
export const forbidden = (msg = 'Ruxsat yo‘q.') => new HttpError(403, msg);
export const conflict = (msg, code) => new HttpError(409, msg, code);

/** async route handler'larni xatolarni next() ga uzatadigan qilib o'raydi. */
export const h = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
