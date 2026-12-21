// Backend API mijozi: uchala ilova mavjud Express API'dan foydalanadi. Bu yerda maxfiy kalit YO'Q —
// Supabase manzili va publishable kalit serverdagi /api/config dan olinadi.
import type { ApiConfig } from './types';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'https://kosonsoy-express-api.onrender.com').trim().replace(/\/+$/, '');

export class ApiError extends Error {
  constructor(public status: number, message: string, public code?: string) { super(message); }
}
export type RequestOptions = { method?: string; body?: unknown; token?: string | null; raw?: Blob; contentType?: string; timeoutMs?: number };

export async function request<T = any>(path: string, { method = 'GET', body, token, raw, contentType, timeoutMs = 60_000 }: RequestOptions = {}): Promise<T> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let r: Response;
  try {
    r = await fetch(API_URL + path, {
      method, signal: ctrl.signal,
      headers: {
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(raw ? { 'content-type': contentType || 'application/octet-stream' } : {}),
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: raw ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new ApiError(0, 'Server bilan aloqa yo‘q. Internetni tekshirib, qayta urinib ko‘ring.');
  } finally { clearTimeout(timer); }
  const data: any = await r.json().catch(() => ({}));
  if (!r.ok) throw new ApiError(r.status, data.error || `Server xatosi (${r.status})`, data.code);
  return data as T;
}

let configPromise: Promise<ApiConfig> | null = null;
export function getConfig(): Promise<ApiConfig> {
  if (!configPromise) configPromise = request<ApiConfig>('/api/config').catch(e => { configPromise = null; throw e; });
  return configPromise;
}
export const errorText = (e: unknown) => (e instanceof Error && e.message) || 'Kutilmagan xatolik.';
