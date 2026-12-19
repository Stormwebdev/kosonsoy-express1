// Supabase Management API orqali SQL bajarish (migratsiyalar, tekshiruvlar).
//   node --env-file=.env scripts/db.mjs staging apply supabase/migrations/004_x.sql
//   node --env-file=.env scripts/db.mjs staging query "select 1"
//   node --env-file=.env scripts/db.mjs prod read "select count(*) from orders"      (faqat o'qish)
//   node --env-file=.env scripts/db.mjs prod apply <fayl> --approved-by-owner         (faqat egasining roziligi bilan)
// Tokenlar va natijadagi maxfiy qiymatlar ekranga chiqarilmaydi.
import { readFile } from 'node:fs/promises';

const REFS = { prod: 'xvcmqvwcthzmmgqydrcn', staging: 'pseccplnjhowjnxmsnbu' };
const [target, cmd, arg, ...flags] = process.argv.slice(2);
const token = process.env.SUPABASE_ACCESS_TOKEN?.trim();
if (!token) { console.error('SUPABASE_ACCESS_TOKEN yo‘q'); process.exit(1); }
const ref = REFS[target];
if (!ref || !['apply', 'query', 'read'].includes(cmd) || !arg) {
  console.error('Foydalanish: db.mjs <staging|prod> <apply|query|read> <fayl|sql> [--approved-by-owner]'); process.exit(1);
}
const readOnly = cmd === 'read';
if (target === 'prod' && !readOnly && !flags.includes('--approved-by-owner')) {
  console.error('Production bazasiga yozish faqat egasining aniq roziligi bilan (--approved-by-owner).'); process.exit(1);
}

export async function runSql(projectRef, query, { readOnly: ro = false } = {}) {
  const r = await fetch(`https://api.supabase.com/v1/projects/${projectRef}/database/query${ro ? '?read_only=true' : ''}`, {
    method: 'POST', headers: { Authorization: `Bearer ${token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ query, ...(ro ? { read_only: true } : {}) }),
  });
  const body = await r.json().catch(() => null);
  if (!r.ok) { const e = new Error(body?.message || `HTTP ${r.status}`); e.status = r.status; throw e; }
  return body;
}

const sql = cmd === 'apply' ? await readFile(arg, 'utf8') : arg;
try {
  const rows = await runSql(ref, sql, { readOnly });
  if (cmd === 'apply') console.log(`✔ ${target}: ${arg} bajarildi`);
  else console.table(Array.isArray(rows) ? rows : [rows]);
} catch (e) {
  console.error(`✖ ${target}: ${e.message}`); process.exit(1);
}
