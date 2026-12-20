// Lokal PostgreSQL (embedded-postgres) ustida Supabase migratsiyalarini sinash uchun yordamchi.
// Production yoki staging bazasiga ULANMAYDI.
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
export const migrationsDir = path.resolve(here, '..', 'migrations');
/** Operatsion tizimdan bo'sh port (parallel test jarayonlari to'qnashmasligi uchun). */
const freePort = () => new Promise((resolve, reject) => { const srv = net.createServer(); srv.once('error', reject); srv.listen(0, '127.0.0.1', () => { const { port } = srv.address(); srv.close(() => resolve(port)); }); });

/** Yangi bo'sh klaster: shim + production nusxasi, so'ng berilgan migratsiyalar. */
export async function startDb({ migrations = [] } = {}) {
  const dir = await mkdtemp(path.join(tmpdir(), 'ke-pg-'));
  const port = await freePort();
  const server = new EmbeddedPostgres({ databaseDir: dir, user: 'postgres', password: 'postgres', port, persistent: false, initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog: () => {}, onError: () => {} });
  await server.initialise();
  await server.start();
  const client = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', password: 'postgres', database: 'postgres' });
  await client.connect();
  await client.query(await readFile(path.join(here, 'supabase-shim.sql'), 'utf8'));
  await client.query(await readFile(path.join(here, 'prod-baseline.sql'), 'utf8'));
  for (const m of migrations) await applyMigration(client, m);
  return {
    client,
    async stop() { await client.end().catch(() => {}); await server.stop().catch(() => {}); await rm(dir, { recursive: true, force: true }).catch(() => {}); },
  };
}

export async function applyMigration(client, file) {
  const sql = await readFile(path.join(migrationsDir, file), 'utf8');
  await client.query(sql);
}

/**
 * So'rovni berilgan rol va JWT claims bilan bajaradi (Supabase'dagi PostgREST/Realtime kabi).
 * Tranzaksiya oxirida har doim ROLLBACK — test ma'lumotlari qolmaydi.
 */
export async function asRole(client, role, claims, fn) {
  await client.query('begin');
  try {
    await client.query(`select set_config('request.jwt.claims', $1, true)`, [JSON.stringify({ role, ...claims })]);
    if (claims?.topic) await client.query(`select set_config('realtime.topic', $1, true)`, [claims.topic]);
    await client.query(`set local role ${role}`);
    return await fn(client);
  } finally {
    await client.query('rollback');
  }
}

/** Xato kodini qaytaradi (masalan 42501 = permission denied) yoki null. */
export async function errCode(promise) {
  try { await promise; return null; } catch (e) { return e.code || e.message; }
}
