import express from 'express';
import cors from 'cors';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { createHash, timingSafeEqual } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { STATUSES, ValidationError, buildOrder, isUuid, publicView } from './orders.js';

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

/** Very small fixed-window rate limiter (per IP). Enough for a single-instance MVP. */
function rateLimit({ windowMs, max, message }) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset <= now) hits.delete(k); }, windowMs).unref();
  return (req, res, next) => {
    const now = Date.now(); const key = req.ip;
    let h = hits.get(key);
    if (!h || h.reset <= now) { h = { count: 0, reset: now + windowMs }; hits.set(key, h); }
    if (++h.count > max) {
      res.set('retry-after', String(Math.ceil((h.reset - now) / 1000)));
      return res.status(429).json({ error: message });
    }
    next();
  };
}

const digest = s => createHash('sha256').update(String(s)).digest();

export function createApp({ store, adminKey, allowedOrigins = [], serveStatic = false, logger = console, limits = {} }) {
  if (!store) throw new Error('store talab qilinadi');
  if (!adminKey) throw new Error('adminKey talab qilinadi');
  const adminDigest = digest(adminKey);

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render va boshqa proxy ortida haqiqiy IP uchun

  app.use((req, res, next) => {
    res.set({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' });
    next();
  });

  const corsMw = cors({
    origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
    methods: ['GET', 'POST', 'PATCH'],
    allowedHeaders: ['content-type', 'x-admin-key'],
    maxAge: 600,
  });
  app.use('/api', corsMw, (req, res, next) => { res.set('cache-control', 'no-store'); next(); });
  app.use('/api', express.json({ limit: '50kb' }));

  const requireAdmin = (req, res, next) => {
    const given = req.get('x-admin-key');
    if (!given || !timingSafeEqual(digest(given), adminDigest)) return res.status(401).json({ error: 'Admin ruxsati talab qilinadi.' });
    next();
  };
  const adminLimiter = rateLimit({ windowMs: 15 * 60_000, max: limits.admin ?? 300, message: 'Juda ko‘p urinish. Keyinroq qayta urinib ko‘ring.' });
  const orderLimiter = rateLimit({ windowMs: 60_000, max: limits.orders ?? 10, message: 'Juda ko‘p buyurtma yuborildi. Bir daqiqadan so‘ng qayta urinib ko‘ring.' });
  const trackLimiter = rateLimit({ windowMs: 60_000, max: limits.track ?? 60, message: 'Juda ko‘p so‘rov. Birozdan so‘ng qayta urinib ko‘ring.' });

  app.get('/api/health', async (req, res) => {
    let database = 'ok';
    try { await store.ping(); } catch (e) { database = 'error'; logger.error(e.message); }
    res.status(database === 'ok' ? 200 : 503).json({ ok: database === 'ok', service: 'Kosonsoy Express API', version: '1.2.0', storage: store.kind, database });
  });

  app.get('/api/statuses', (req, res) => res.json(STATUSES));

  app.post('/api/orders', orderLimiter, async (req, res, next) => {
    try {
      for (let attempt = 0; attempt < 3; attempt++) {
        const order = buildOrder(req.body);
        try {
          const saved = await store.insert(order);
          return res.status(201).json({ ok: true, order: publicView(saved) });
        } catch (e) { if (e.code !== 'DUPLICATE') throw e; }
      }
      throw new Error('Buyurtma raqami yaratilmadi');
    } catch (e) { next(e); }
  });

  // Mijoz o'z buyurtmasini faqat maxfiy publicId (UUID) orqali kuzatadi.
  app.get('/api/orders/:publicId', trackLimiter, async (req, res, next) => {
    try {
      if (!isUuid(req.params.publicId)) return res.status(404).json({ error: 'Buyurtma topilmadi.' });
      const order = await store.getByPublicId(req.params.publicId.toLowerCase());
      return order ? res.json(publicView(order)) : res.status(404).json({ error: 'Buyurtma topilmadi.' });
    } catch (e) { next(e); }
  });

  app.get('/api/admin/orders', adminLimiter, requireAdmin, async (req, res, next) => {
    try {
      const status = req.query.status ? String(req.query.status) : undefined;
      if (status && !STATUSES.includes(status)) return res.status(400).json({ error: 'Buyurtma holati noto‘g‘ri.' });
      res.json(await store.list({ status, limit: 500 }));
    } catch (e) { next(e); }
  });

  app.patch('/api/admin/orders/:id', adminLimiter, requireAdmin, async (req, res, next) => {
    try {
      const status = req.body?.status;
      if (!STATUSES.includes(status)) return res.status(400).json({ error: 'Buyurtma holati noto‘g‘ri.' });
      const id = String(req.params.id).toUpperCase();
      if (!/^KE-[A-Z0-9]{5,12}$/.test(id)) return res.status(404).json({ error: 'Buyurtma topilmadi.' });
      const order = await store.updateStatus(id, status);
      return order ? res.json({ ok: true, order }) : res.status(404).json({ error: 'Buyurtma topilmadi.' });
    } catch (e) { next(e); }
  });

  app.use('/api', (req, res) => res.status(404).json({ error: 'API manzili topilmadi.' }));

  // Ixtiyoriy: lokal "bitta server" rejimi uchun build qilingan frontendni ham beradi.
  if (serveStatic && existsSync(distDir)) {
    app.use(express.static(distDir, { index: 'index.html' }));
    app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof ValidationError) return res.status(400).json({ error: err.message });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON formati noto‘g‘ri.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'So‘rov hajmi juda katta.' });
    logger.error(err);
    res.status(500).json({ error: 'Serverda xatolik yuz berdi. Birozdan so‘ng qayta urinib ko‘ring.' });
  });

  return app;
}
