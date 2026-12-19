// Mavjud Supabase public.orders jadvalini backend kutayotgan tuzilma bilan solishtiradi.
// FAQAT O'QIYDI: PostgREST OpenAPI sxemasini va qatorlar sonini oladi.
// Kalitlar va mijoz ma'lumotlari ekranga chiqarilmaydi.
//   npm run db:inspect
const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
const key = (process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY)?.trim();

if (!url || !key) {
  console.error('SUPABASE_URL va SUPABASE_SERVICE_ROLE_KEY .env faylda belgilanmagan.');
  process.exit(1);
}
if (key.startsWith('sb_publishable_') || /"role"\s*:\s*"anon"/.test(Buffer.from(key.split('.')[1] || '', 'base64').toString())) {
  console.error('Bu anon/publishable kalit. Serverga service_role yoki secret (sb_secret_...) kalit kerak.');
  process.exit(1);
}
const headers = { apikey: key, Accept: 'application/openapi+json' };
if (!key.startsWith('sb_')) headers.Authorization = `Bearer ${key}`; // eski JWT kalitlar

const EXPECTED = {
  id: { type: 'text', required: true },
  public_id: { type: 'uuid', required: true },
  status: { type: 'text', required: true },
  customer_name: { type: 'text', required: true },
  phone: { type: 'text', required: true },
  address: { type: 'text', required: true },
  note: { type: 'text', required: true },
  payment_method: { type: 'text', required: true },
  items: { type: 'jsonb', required: true },
  // PostgREST butun sonlarni PG nomi (integer/bigint) yoki OpenAPI formati (int32/int64) bilan ko'rsatishi mumkin.
  total: { type: 'integer|bigint|numeric|int32|int64', required: true },
  currency: { type: 'text', required: true },
  created_at: { type: 'timestamp with time zone', required: true },
  updated_at: { type: 'timestamp with time zone', required: false },
};

console.log(`Loyiha: ${new URL(url).host}\n`);
const r = await fetch(`${url}/rest/v1/`, { headers });
if (!r.ok) {
  console.error(`Sxemani olib bo'lmadi: HTTP ${r.status}. Kalit va URL to'g'riligini tekshiring.`);
  process.exit(1);
}
const spec = await r.json();

// Ruxsatni to'g'ridan-to'g'ri tekshirish (faqat SELECT, 0 qator, ma'lumot chiqarilmaydi).
const probe = await fetch(`${url}/rest/v1/orders?select=id&limit=0`, { headers: { ...headers, Accept: 'application/json' } });
if (!probe.ok) {
  const body = await probe.json().catch(() => ({}));
  if (body.code === '42501') {
    console.error('service_role public.orders jadvaliga SELECT ruxsatiga ega emas (42501 permission denied).');
    console.error('Yechim: supabase/migrations/002_grant_service_role_orders.sql (ruxsat bilan ishga tushiriladi).');
  } else {
    console.error(`orders jadvalini o'qib bo'lmadi: HTTP ${probe.status} ${body.code || ''} ${body.message || ''}`);
  }
  process.exit(1);
}
console.log('SELECT ruxsati: OK');

const def = spec.definitions?.orders;
if (!def) {
  console.error("public.orders jadvali API sxemasida ko'rinmadi ('public' sxemasi Data API'da yoqilmaganmi?).");
  process.exit(1);
}

const actual = Object.fromEntries(Object.entries(def.properties).map(([name, p]) => [name, {
  type: p.format || p.type, required: (def.required || []).includes(name), pk: /<pk\/>/.test(p.description || ''),
  hasDefault: p.default !== undefined,
}]));

console.log('Mavjud ustunlar:');
for (const [n, c] of Object.entries(actual)) console.log(`  ${n.padEnd(18)} ${c.type}${c.pk ? '  [PK]' : ''}${c.required ? '  NOT NULL' : ''}${c.hasDefault ? '  (default bor)' : ''}`);

const missing = [], wrongType = [];
for (const [n, e] of Object.entries(EXPECTED)) {
  const a = actual[n];
  if (!a) missing.push(n);
  else if (!new RegExp(`^(${e.type})$`).test(a.type)) wrongType.push(`${n}: mavjud=${a.type}, kerak=${e.type}`);
}
const extra = Object.keys(actual).filter(n => !EXPECTED[n]);
const extraRequired = extra.filter(n => actual[n].required && !actual[n].hasDefault);

const c = await fetch(`${url}/rest/v1/orders?select=*`, { method: 'HEAD', headers: { ...headers, Accept: 'application/json', Prefer: 'count=exact', Range: '0-0' } });
const count = c.headers.get('content-range')?.split('/')[1] ?? "noma'lum";

console.log(`\nQatorlar soni: ${count}`);
console.log(`Yetishmayotgan ustunlar: ${missing.join(', ') || "yo'q"}`);
console.log(`Turi mos kelmaydigan: ${wrongType.join('; ') || "yo'q"}`);
console.log(`Qo'shimcha ustunlar: ${extra.join(', ') || "yo'q"}`);
if (extraRequired.length) console.log(`  ⚠ default'siz NOT NULL qo'shimcha ustunlar (backend insert'ni buzadi): ${extraRequired.join(', ')}`);
if (actual.id && !actual.id.pk) console.log("  ⚠ 'id' birlamchi kalit emas");

const compatible = !missing.length && !wrongType.length && !extraRequired.length;
console.log(`\nXULOSA: ${compatible ? 'jadval backend bilan MOS.' : 'MOS EMAS — moslashtirish rejasi kerak (hech narsa o‘zgartirilmadi).'}`);
console.log("Eslatma: RLS, siyosatlar va CHECK cheklovlarini API ko'rsatmaydi — ular uchun supabase/inspect_orders.sql dan foydalaning.");
