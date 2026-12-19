import pg from 'pg';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// bigint (int8) ustunlarni JS number sifatida o'qish (narxlar/ID'lar Number.MAX_SAFE_INTEGER dan ancha kichik).
pg.types.setTypeParser(20, v => (v === null ? null : Number(v)));
// numeric (reyting) → number
pg.types.setTypeParser(1700, v => (v === null ? null : Number(v)));

const caPath = path.resolve(path.dirname(fileURLToPath(import.meta.url)), 'certs', 'supabase-ca-2021.crt');

/** Supabase Postgres'ga (pooler) sertifikati TEKSHIRILGAN TLS bilan ulanish. */
export function createPool(connectionString, { max = 5, ssl = 'verify' } = {}) {
  const sslOpt = ssl === false ? false : { ca: readFileSync(caPath, 'utf8'), rejectUnauthorized: true };
  const pool = new pg.Pool({ connectionString, max, ssl: sslOpt, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
  pool.on('error', () => { /* bo'sh turgan ulanish uzilsa — pool o'zi qayta ulanadi */ });
  return pool;
}

/** Tranzaksiya: fn(client) muvaffaqiyatli bo'lsa COMMIT, xato bo'lsa ROLLBACK. */
export async function tx(pool, fn) {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const result = await fn(client);
    await client.query('commit');
    return result;
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
