// Test muhiti: lokal PostgreSQL (barcha migratsiyalar) + ilova kosonsoy_api roli bilan (production'dagi huquqlar).
// Supabase Auth/Storage/Push/SMS o'rniga soxta (lekin xatti-harakati mos) obyektlar.
import { readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { startDb, migrationsDir } from '../../supabase/tests/harness.mjs';
import { createApp } from '../app.js';
import { createNotifier } from '../services/notify.js';
import { validateImage } from '../services/storage.js';

export const ADMIN_KEY = 'test-admin-key-0123456789abcdef';
export const ORIGIN = 'https://kosonsoy.example';
export const KOSONSOY = { lat: 41.2565, lng: 71.5458 };

const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');

/** Lokal PostgreSQL + migratsiyalar; ilova uchun kosonsoy_api pool'i. */
export async function startStack() {
  const db = await startDb();
  const files = (await readdir(migrationsDir)).filter(f => /^\d{3}_.*\.sql$/.test(f) && f >= '003').sort();
  for (const f of files) await db.client.query(await readFile(path.join(migrationsDir, f), 'utf8'));
  await db.client.query(`alter role kosonsoy_api password 'test-api-password'`);
  const { port } = db.client;
  const pool = new pg.Pool({ host: '127.0.0.1', port, user: 'kosonsoy_api', password: 'test-api-password', database: 'postgres', max: 5 });
  pg.types.setTypeParser(20, v => (v === null ? null : Number(v)));
  pg.types.setTypeParser(1700, v => (v === null ? null : Number(v)));
  return { db, su: db.client, pool, async stop() { await pool.end().catch(() => {}); await db.stop(); } };
}

/** Soxta Supabase Auth: tokenlar xaritasi + foydalanuvchi yaratish (auth.users ga yozadi). */
export function fakeAuth(su) {
  const tokens = new Map();
  const token = claims => {
    const t = `${b64({ alg: 'ES256', typ: 'JWT' })}.${b64({ ...claims, n: randomUUID() })}.c2lnbmF0dXJl`;
    tokens.set(t, claims);
    return t;
  };
  return {
    tokens,
    verifyToken: async t => { const c = tokens.get(t); if (!c) throw new Error('AuthInvalidJwtError'); return c; },
    authAdmin: {
      async createUser({ email }) {
        const { rows } = await su.query(`insert into auth.users (email) values ($1) on conflict (email) do nothing returning id`, [email]);
        if (!rows[0]) throw Object.assign(new Error('Bu email bilan hisob allaqachon mavjud.'), { status: 409 });
        return { id: rows[0].id, email };
      },
    },
    /** Yangi foydalanuvchi va uning tokeni. */
    async user(email = `u-${randomUUID().slice(0, 8)}@test.local`, extra = {}) {
      const { rows } = await su.query(`insert into auth.users (email) values ($1) returning id`, [email]);
      const id = rows[0].id;
      return { id, email, token: token({ sub: id, role: 'authenticated', email, ...extra }) };
    },
    token,
  };
}

export function fakeStorage() {
  const files = new Map();
  return {
    files,
    publicUrl: (bucket, p) => `https://storage.test/${bucket}/${p}`,
    async upload(bucket, folder, buf, contentType) {
      const ext = validateImage(buf, contentType, bucket);
      const p = `${folder}/${randomUUID()}.${ext}`;
      files.set(`${bucket}/${p}`, buf.length);
      return { path: p, url: `https://storage.test/${bucket}/${p}` };
    },
    async remove(bucket, p) { files.delete(`${bucket}/${p}`); },
  };
}

export const quietLogger = () => {
  const logs = [];
  const log = (...a) => logs.push(a.join(' '));
  return { logs, error: log, warn: log, log };
};

/** To'liq ilova: haqiqiy notifier (soxta push/sms yozib boradi), soxta auth/storage. */
export async function startApp(stack, opts = {}) {
  const auth = opts.auth ?? fakeAuth(stack.su);
  const sent = { push: [], sms: [] };
  const push = opts.push === null ? null : { publicKey: 'test-vapid', async send(sub, payload) { sent.push.push({ endpoint: sub.endpoint, ...payload }); return 'sent'; } };
  const sms = opts.sms === null ? null : { async send(phone, msg) { sent.sms.push({ phone, msg }); } };
  const logger = opts.logger ?? quietLogger();
  const notifier = createNotifier({ pool: stack.pool, push, expoPush: opts.expoPush ?? null, sms, logger });
  const storage = opts.storage ?? fakeStorage();
  const app = createApp({
    pool: stack.pool, adminKey: ADMIN_KEY, adminKeyFallback: opts.adminKeyFallback ?? true,
    verifyToken: opts.verifyToken === undefined ? auth.verifyToken : opts.verifyToken,
    authAdmin: auth.authAdmin, storage, notifier, push, sms, allowedOrigins: [ORIGIN], logger,
    geocoder: { reverse: async () => 'Kosonsoy, sinov ko‘chasi' },
    places: opts.places ?? { list: async () => ({ places: [{ id: 'node/1', name: 'Diydor Kafe', category: 'cafe', lat: 41.25, lng: 71.54, osmUrl: 'https://www.openstreetmap.org/node/1' }], source: 'OpenStreetMap (ODbL)' }) },
    limits: { orders: 1000, track: 1000, admin: 10000, register: 1000, gps: 1000, ...(opts.limits || {}) },
    cfg: { supabaseUrl: 'https://test.supabase.co', supabasePublishableKey: 'sb_publishable_test', payme: opts.payme ?? null, siteUrl: 'https://site.test' },
  });
  const server = await new Promise(r => { const s = app.listen(0, '127.0.0.1', () => r(s)); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const api = (p, { body, headers = {}, token, raw, ...o } = {}) => fetch(base + p, {
    ...o,
    headers: { ...(body !== undefined && !raw ? { 'content-type': 'application/json' } : {}), ...(token ? { authorization: `Bearer ${token}` } : {}), ...headers },
    body: raw ?? (body === undefined ? undefined : typeof body === 'string' ? body : JSON.stringify(body)),
  });
  const json = async (p, o) => { const r = await api(p, o); return { status: r.status, body: await r.json().catch(() => null), headers: r.headers }; };
  return { app, server, base, api, json, auth, notifier, sent, storage, logger, close: () => new Promise(r => server.close(r)) };
}

/** Admin foydalanuvchi (staff jadvalida) va uning tokeni. */
export async function makeAdmin(stack, auth) {
  const u = await auth.user(`admin-${randomUUID().slice(0, 6)}@test.local`);
  await stack.su.query(`insert into public.staff (user_id, role) values ($1, 'admin')`, [u.id]);
  return u;
}
/** Tasdiqlangan kuryer va uning tokeni. */
export async function makeCourier(stack, auth, { status = 'approved', phone = '+998901110000' } = {}) {
  const u = await auth.user(`courier-${randomUUID().slice(0, 6)}@test.local`);
  await stack.su.query(`insert into public.couriers (id, email, status, first_name, last_name, phone, vehicle_type, kind) values ($1,$2,$3,'Ali','Valiyev',$4,'motorcycle','internal')`,
    [u.id, u.email, status, phone]);
  return u;
}

export const validOrder = (over = {}) => ({
  items: [{ id: 101, qty: 2 }, { id: 103, qty: 1 }], address: 'Kosonsoy tumani, Istiqlol ko‘chasi, 15-uy',
  phone: '+998 90 123 45 67', customerName: 'Ali', note: 'Uy', paymentMethod: 'cash', location: KOSONSOY, ...over,
});
