import express from 'express';
import { EventEmitter } from 'node:events';
import cors from 'cors';
import path from 'node:path';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ValidationError } from './orders.js';
import { HttpError } from './errors.js';
import { createAuth } from './auth.js';
import { getStaff, getCourier } from './repo/people.js';
import { getOrder } from './repo/orders.js';
import { createDeliveryService } from './services/delivery.js';
import { publicRoutes, createCatalogCache, createGeocoder } from './routes/public.js';
import { meRoutes } from './routes/me.js';
import { courierRoutes } from './routes/courier.js';
import { adminRoutes } from './routes/admin.js';
import { createPayme } from './services/payme.js';
import { DEFAULT_BBOX } from './geo.js';
import { createPlaces } from './services/places.js';
import { createPayouts } from './services/payouts.js';
import { createGpsState } from './services/gps-state.js';
import { createRouter } from './services/routing.js';

const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');

/**
 * @param {object} o
 * @param {import('pg').Pool} o.pool  kosonsoy_api roli bilan ulangan Postgres pool
 * @param {object} o.cfg  { supabaseUrl, supabasePublishableKey, googleAuth, payme:{merchantId,key,test}|null, bbox, siteUrl }
 */
export function createApp({
  pool, cfg = {}, adminKey, adminKeyFallback = true, verifyToken = null, authAdmin = null, storage = null,
  notifier = null, push = null, sms = null, geocoder = null, places = null, router = null, allowedOrigins = [], serveStatic = false, logger = console, limits = {},
}) {
  if (!pool) throw new Error('pool talab qilinadi');
  const keyEnabled = Boolean(adminKeyFallback && adminKey);
  if (!keyEnabled && !verifyToken) throw new Error('Admin kirish usuli yo‘q: verifyToken yoki adminKey (fallback) kerak');
  cfg = { bbox: DEFAULT_BBOX, siteUrl: '', ...cfg };

  const auth = createAuth({ verifyToken, getStaff: id => getStaff(pool, id), getCourier: id => getCourier(pool, id), adminKey, keyFallback: keyEnabled, logger });
  // Admin panel uchun real vaqt hodisalari (SSE): buyurtma yaratildi / holati o'zgardi.
  const events = new EventEmitter();
  events.setMaxListeners(100);
  const emit = (type, order) => events.emit('admin', { type, order: order && { id: order.id, status: order.status, total: order.total, address: order.address, createdAt: order.createdAt, courierId: order.courierId ?? null } });
  const busNotifier = {
    ...(notifier || {}),
    orderCreated: o => { emit('order.created', o); return notifier?.orderCreated?.(o); },
    orderStatusChanged: (o, x) => { emit('order.updated', o); return notifier?.orderStatusChanged?.(o, x); },
    courierAssigned: x => { emit('order.updated', x.order); return notifier?.courierAssigned?.(x); },
    courierRejected: o => { emit('order.updated', o); return notifier?.courierRejected?.(o); },
    assignmentCancelled: x => { emit('order.updated', x.order); return notifier?.assignmentCancelled?.(x); },
    enqueue: (...a) => notifier?.enqueue?.(...a),
  };
  // Kuryer joylashuvi/GPS holati — faqat admin oqimiga (requireAdmin) boradi
  const gpsState = createGpsState();
  const emitCourier = courier => events.emit('admin', { type: 'courier.gps', courier });
  const delivery = createDeliveryService({ pool, notifier: busNotifier, logger,
    onLocation: ({ courierId, lat, lng, at }) => { gpsState.set(courierId, 'on'); emitCourier({ id: courierId, location: { lat, lng, at }, gpsState: 'active' }); } });
  const catalogCache = createCatalogCache(pool);
  const deps = {
    pool, cfg, auth, delivery, notifier: busNotifier, events, gpsState, emitCourier, push, sms, storage, catalogCache, limits, logger,
    payouts: createPayouts({ pool }),
    places: places ?? createPlaces({ userAgent: 'KosonsoyExpress/2.0', logger }), // Overpass qavsli User-Agent'ni 406 bilan rad etadi
    router: router ?? createRouter({ baseUrl: cfg.osrmUrl || undefined, userAgent: 'KosonsoyExpress/2.0', logger }),
    authAdmin: authAdmin ?? { createUser: async () => { throw Object.assign(new Error('Ro‘yxatdan o‘tish serverda sozlanmagan.'), { status: 503 }); } },
    geocoder: geocoder ?? createGeocoder({ userAgent: 'KosonsoyExpress/2.0 (+https://kosonsoy-express1.vercel.app)' }),
  };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // Render proxy ortida haqiqiy IP uchun

  app.use((req, res, next) => {
    res.set({ 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY' });
    next();
  });

  // Payme serveri bizga to'g'ridan-to'g'ri murojaat qiladi (brauzer emas) — CORS kerak emas.
  if (cfg.payme?.key) {
    const payme = createPayme({ pool, merchantKey: cfg.payme.key, logger, onPaid: async orderId => {
      const o = await getOrder(pool, orderId);
      if (o?.customerUserId) await notifier?.enqueue({ recipientType: 'customer', userId: o.customerUserId, orderId, channels: ['inapp', 'push'],
        event: 'payment_paid', title: `Buyurtma ${orderId}`, body: 'To‘lov qabul qilindi.', dedupe: `order:${orderId}:paid` });
    } });
    app.post('/api/payments/payme', express.json({ limit: '20kb' }), payme);
  } else {
    app.post('/api/payments/payme', (req, res) => res.status(503).json({ error: 'Payme hali ulanmagan (merchant hisobi kerak).' }));
  }

  const corsMw = cors({
    origin: (origin, cb) => cb(null, !origin || allowedOrigins.includes(origin)),
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE'],
    allowedHeaders: ['content-type', 'authorization', 'x-admin-key'],
    maxAge: 600,
  });
  app.use('/api', corsMw, (req, res, next) => { res.set('cache-control', 'no-store'); next(); });
  app.use('/api', express.json({ limit: '50kb' }));

  app.use(publicRoutes(deps));
  app.use(meRoutes(deps));
  app.use(courierRoutes(deps));
  app.use(adminRoutes(deps));

  app.use('/api', (req, res) => res.status(404).json({ error: 'API manzili topilmadi.' }));

  // Ixtiyoriy: lokal "bitta server" rejimi uchun build qilingan frontendni ham beradi.
  if (serveStatic && existsSync(distDir)) {
    app.use(express.static(distDir, { index: 'index.html' }));
    app.get(/^\/courier(\/.*)?$/, (req, res) => res.sendFile(path.join(distDir, 'courier', 'index.html')));
    app.get(/^\/(?!api\/).*/, (req, res) => res.sendFile(path.join(distDir, 'index.html')));
  }

  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err instanceof ValidationError) return res.status(400).json({ error: err.message });
    if (err instanceof HttpError) return res.status(err.status).json({ error: err.message, ...(err.code ? { code: err.code } : {}) });
    if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON formati noto‘g‘ri.' });
    if (err.type === 'entity.too.large') return res.status(413).json({ error: 'So‘rov hajmi juda katta.' });
    if (Number.isInteger(err.status) && err.status >= 400 && err.status < 500) return res.status(err.status).json({ error: err.message });
    logger.error(`[api] ${req.method} ${req.path}: ${err?.message || err}`);
    res.status(500).json({ error: 'Serverda xatolik yuz berdi. Birozdan so‘ng qayta urinib ko‘ring.' });
  });

  return Object.assign(app, { deps });
}
