// Backend API mijozi (mijoz, admin va kuryer ilovalari uchun umumiy).
export const API = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(status, message, code) { super(message); this.status = status; this.code = code; }
}

/**
 * @param {string} path
 * @param {{method?:string, body?:any, token?:string|null, raw?:Blob|ArrayBuffer, contentType?:string, headers?:object, signal?:AbortSignal}} o
 */
export async function request(path, { method = 'GET', body, token, raw, contentType, headers = {}, signal } = {}) {
  let r;
  try {
    r = await fetch(API + path, {
      method, signal,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(raw ? { 'content-type': contentType } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
        ...headers,
      },
      body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new ApiError(0, 'Server bilan aloqa yo‘q. Internetni tekshirib, qayta urinib ko‘ring.');
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error || `Server xatosi (${r.status})`, data.code);
  return data;
}

let configPromise = null;
/** /api/config (keshlanadi): Supabase manzili, publishable kalit, yoqilgan funksiyalar. */
export function getConfig() {
  if (!configPromise) configPromise = request('/api/config').catch(e => { configPromise = null; throw e; });
  return configPromise;
}

export const money = n => new Intl.NumberFormat('uz-UZ').format(n || 0) + ' so‘m';
export const readLS = (k, fallback) => { try { const v = JSON.parse(localStorage.getItem(k)); return v ?? fallback; } catch { return fallback; } };
export const fmtDate = d => d ? new Date(d).toLocaleString('uz-UZ', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '';
