import http from 'node:http';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomUUID, timingSafeEqual } from 'node:crypto';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const dataDir = path.join(__dirname, 'data');
const ordersFile = path.join(dataDir, 'orders.json');
const PORT = Number(process.env.PORT || 4000);
const ADMIN_KEY = process.env.ADMIN_KEY || '';
if (process.env.NODE_ENV === 'production' && ADMIN_KEY.length < 24) {
  console.error('Production rejimida ADMIN_KEY kamida 24 belgidan iborat bo‘lishi kerak.');
  process.exit(1);
}
const catalogPrices = new Map([[101,59500],[102,32000],[103,9000],[104,28000],[105,35000],[201,6000],[202,18000],[203,12000],[301,14000],[302,17000],[303,16000],[401,79000],[402,149000]]);
function isAdmin(req) {
  const supplied = String(req.headers['x-admin-key'] || '');
  if (!ADMIN_KEY || supplied.length !== ADMIN_KEY.length) return false;
  return timingSafeEqual(Buffer.from(supplied), Buffer.from(ADMIN_KEY));
}
const allowedStatuses = ['Qabul qilindi', 'Tayyorlanmoqda', 'Kuryerga topshirildi', 'Yetkazildi', 'Bekor qilindi'];

async function getOrders() {
  try { return JSON.parse(await readFile(ordersFile, 'utf8')); }
  catch { return []; }
}
async function saveOrders(orders) {
  await mkdir(dataDir, { recursive: true });
  await writeFile(ordersFile, JSON.stringify(orders, null, 2));
}
function send(res, status, data) {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(data));
}
async function body(req) {
  let raw = '';
  for await (const chunk of req) { raw += chunk; if (raw.length > 1_000_000) throw new Error('So‘rov hajmi juda katta'); }
  return raw ? JSON.parse(raw) : {};
}
const mime = { '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.webp':'image/webp', '.svg':'image/svg+xml', '.ico':'image/x-icon', '.json':'application/json; charset=utf-8' };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
    if (req.method === 'OPTIONS') { res.writeHead(204, { 'access-control-allow-methods':'GET,POST,PATCH,OPTIONS', 'access-control-allow-headers':'content-type,x-admin-key' }); return res.end(); }
    if (url.pathname === '/api/health' && req.method === 'GET') return send(res, 200, { ok:true, service:'Kosonsoy Express API', version:'1.1.0' });
    if (url.pathname === '/api/categories' && req.method === 'GET') return send(res, 200, [
      { id:'food', name:'Taomlar' }, { id:'market', name:'Supermarket' }, { id:'pharmacy', name:'Dorixona' },
      { id:'shops', name:'Do‘konlar' }, { id:'parcel', name:'Posilka' }, { id:'flowers', name:'Gullar' }, { id:'services', name:'Xizmatlar' }
    ]);
    if (url.pathname === '/api/orders' && req.method === 'POST') {
      const input = await body(req);
      if (!Array.isArray(input.items) || input.items.length < 1) return send(res, 400, { error:'Savat bo‘sh bo‘lmasligi kerak.' });
      if (!input.address || String(input.address).trim().length < 6) return send(res, 400, { error:'Yetkazib berish manzilini to‘liq kiriting.' });
      const items = input.items.map(item => ({ id:Number(item.id), name:String(item.name || '').slice(0,120), price:catalogPrices.get(Number(item.id)), qty:Number(item.qty) }));
      if (items.some(i => !Number.isInteger(i.id) || !catalogPrices.has(i.id) || !i.name || !Number.isInteger(i.qty) || i.qty < 1 || i.qty > 20)) return send(res, 400, { error:'Savatdagi mahsulot ma’lumotlari noto‘g‘ri yoki katalogda mavjud emas.' });
      const total = items.reduce((sum, item) => sum + item.price * item.qty, 0);
      const order = { id:`KE-${Date.now().toString().slice(-7)}-${randomUUID().slice(0,4).toUpperCase()}`, publicId:randomUUID(), status:allowedStatuses[0], createdAt:new Date().toISOString(), address:String(input.address).trim().slice(0,500), note:String(input.note || '').slice(0,500), customerName:String(input.customerName || 'Mehmon').slice(0,100), phone:String(input.phone || '').slice(0,30), paymentMethod:input.paymentMethod === 'cash' ? 'cash' : 'card_on_delivery', items, total, currency:'UZS' };
      const orders = await getOrders(); orders.unshift(order); await saveOrders(orders);
      return send(res, 201, { ok:true, order });
    }
    if (url.pathname === '/api/orders' && req.method === 'GET') {
      if (!isAdmin(req)) return send(res, 401, { error:'Admin ruxsati talab qilinadi.' });
      return send(res, 200, await getOrders());
    }
    const track = url.pathname.match(/^\/api\/orders\/([A-Za-z0-9-]+)$/);
    if (track && req.method === 'GET') {
      const order = (await getOrders()).find(o => o.id.toLowerCase() === track[1].toLowerCase() || o.publicId === track[1]);
      return order ? send(res, 200, { id:order.id, status:order.status, createdAt:order.createdAt, total:order.total, items:order.items }) : send(res, 404, { error:'Buyurtma topilmadi.' });
    }
    const update = url.pathname.match(/^\/api\/admin\/orders\/([A-Za-z0-9-]+)$/);
    if (update && req.method === 'PATCH') {
      if (!isAdmin(req)) return send(res, 401, { error:'Admin ruxsati talab qilinadi.' });
      const input = await body(req);
      if (!allowedStatuses.includes(input.status)) return send(res, 400, { error:'Buyurtma holati noto‘g‘ri.' });
      const orders = await getOrders(); const index = orders.findIndex(o => o.id.toLowerCase() === update[1].toLowerCase());
      if (index < 0) return send(res, 404, { error:'Buyurtma topilmadi.' });
      orders[index].status = input.status; orders[index].updatedAt = new Date().toISOString(); await saveOrders(orders);
      return send(res, 200, { ok:true, order:orders[index] });
    }
    // Serve the built Vite application in production.
    const requested = decodeURIComponent(url.pathname === '/' ? '/index.html' : url.pathname);
    const filePath = path.resolve(root, 'dist', `.${requested}`);
    if (!filePath.startsWith(path.join(root, 'dist')) || !existsSync(filePath)) {
      const fallback = path.join(root, 'dist', 'index.html');
      if (existsSync(fallback)) { res.writeHead(200, { 'content-type':mime['.html'] }); return res.end(await readFile(fallback)); }
      return send(res, 404, { error:'Frontend build topilmadi. Avval npm run build bajaring.' });
    }
    res.writeHead(200, { 'content-type':mime[path.extname(filePath)] || 'application/octet-stream' });
    res.end(await readFile(filePath));
  } catch (error) {
    send(res, 500, { error:error instanceof SyntaxError ? 'JSON formati noto‘g‘ri.' : 'Serverda xatolik yuz berdi.' });
  }
});
server.listen(PORT, '0.0.0.0', () => console.log(`Kosonsoy Express API: http://localhost:${PORT}`));
