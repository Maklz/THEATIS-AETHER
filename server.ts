import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import cron from 'node-cron';
import path from 'path';
import crypto from 'crypto';
import { gzipSync } from 'node:zlib';
import os from 'node:os';
import { createServer as createViteServer } from 'vite';

import { PORT, ADMIN_SECRET, FRONTEND_ORIGIN, PUBLIC_BASE_URL, TELEGRAM_BOT_TOKEN, ADMIN_EMAILS } from './server/config';
import { signJwt, requireAuth, verifyUnsubToken, signEmailToken, verifyEmailToken } from './server/auth';
import { userDb } from './server/db/userdb';
import {
  globalNews,
  dailyReports,
  emailSubscribers,
  registeredUsers,
  targetChannels,
  MAX_USER_CHANNELS,
  userForwardQueues,
  emailQueue,
  sentMessagesCache,
  systemStatus,
  cleanOldNews,
  harvestStats,
} from './server/state';
import { processTelegramQueue, testTelegramConnection } from './server/services/telegram';
import { processEmailQueue, sendDigest, sendCriticalAlert, sendVerificationEmail } from './server/services/email';
import { processForwarding } from './server/services/forwarding';
import { fullHarvest } from './server/services/scraper';
import { generateDailyAnalysis } from './server/services/analysis';
import { runAutomatedAlertAnalysis, activeAlerts, sendAlertToTelegram } from './server/services/alerts';
import { translateBatch } from './server/services/translation';
import { computeThreatMetrics, forecastTrajectory } from './server/services/scoring';
import { buildTrajectoryForecast } from './server/services/trajectoryForecast';
import { buildEntityIntel } from './server/services/entityIntel';
import { fetchRegionalIntelligence } from './server/mcp/index';
import { paymentController } from './server/services/payments/paymentController';
import { rateLimitAgent } from './server/middleware/rateLimiter';
import { injectHoneytokens, wafSecurityMiddleware } from './server/middleware/honeytokens';
import { nasaFirmsCollector } from './server/services/collectors/NasaFirmsCollector';
import { feodoC2Collector } from './server/services/collectors/FeodoC2Collector';
import { computeWeakSignals } from './server/services/weakSignals';
import { getOrUpdateForecast, getForecastHistory } from './server/services/forecast/engine';
import { getSourceRegistry, getSourceById, getSourceHealth, getAllSourceHealth } from './server/sources/registry';
import { forecastDb } from './server/db/forecastdb';
import { adsbCollector } from './server/services/collectors/AdsbCollector';
import { acledCollector } from './server/services/collectors/AcledCollector';
import { pipelineEngine } from './server/queue/pipeline';
import { monitoringEngine } from './server/services/monitoring/engine';
import { monitoringRouter } from './server/services/monitoring/router';
import { evaluateAlerts } from './server/services/monitoring/alerts';

const app = express();

// Security and CORS
// Note: We use a relaxed helmet policy for development to allow Vite client scripts
app.use(
  helmet({
    contentSecurityPolicy: false, // Let Vite manage CSP during development
    crossOriginEmbedderPolicy: false,
  })
);

app.use(
  cors({
    origin: FRONTEND_ORIGIN,
    methods: ['GET', 'POST'],
  })
);

app.use(express.json({ limit: '10kb' }));

// Middleware to skip ngrok warnings if any
app.use((req, res, next) => {
  res.setHeader('ngrok-skip-browser-warning', 'true');
  next();
});

// HTTPS enforcement in production: redirect plain HTTP → HTTPS via X-Forwarded-Proto.
// Works behind nginx, Caddy, Cloudflare, or any reverse proxy that sets this header.
if (process.env.NODE_ENV === 'production') {
  app.use((req: any, res: any, next: any) => {
    const proto = req.headers['x-forwarded-proto'];
    if (proto && proto !== 'https') {
      return res.redirect(301, `https://${req.headers.host}${req.url}`);
    }
    next();
  });
}

const subscribeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Слишком много запросов. Попробуйте позже.' },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15, // Limit each IP to 15 authentication requests per window
  message: { error: 'Слишком много попыток входа или регистрации. Пожалуйста, попробуйте позже через 15 минут.' },
});

// Guards the side-effectful diagnostic/dispatch endpoints (Telegram posts, mass email) from abuse.
const diagnosticLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 6,
  message: { error: 'Слишком много диагностических запросов. Попробуйте позже.' },
});

const alertPostLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  message: { error: 'Слишком много запросов на публикацию инцидента. Попробуйте позже.' },
});

// Guards the outbound webhook proxy: without this the server is an HTTP request amplifier.
const webhookLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  message: { error: 'Слишком много тестов webhook. Попробуйте позже.' },
});

// gzip JSON responses (Node built-in zlib — no npm dependency).
// Only res.json is wrapped, so SSE streams that use res.write are unaffected.
app.use((req: any, res: any, next: any) => {
  if (!String(req.headers['accept-encoding'] || '').includes('gzip')) return next();
  const originalJson = res.json.bind(res);
  res.json = (body: any) => {
    let raw: Buffer;
    try {
      raw = Buffer.from(JSON.stringify(body));
    } catch {
      return originalJson(body);
    }
    if (raw.length < 1024) return originalJson(body); // overhead exceeds the gain
    const gz = gzipSync(raw);
    res.setHeader('Content-Encoding', 'gzip');
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Length', String(gz.length));
    res.setHeader('Vary', 'Accept-Encoding');
    return res.end(gz);
  };
  next();
});

// ── WAF (input validation) ──────────────────────────────────────────────────
// Runs on every /api request before auth, blocking SQLi / XSS / traversal /
// command-injection signatures in path, query and (structured) body.
app.use('/api', wafSecurityMiddleware);

// ── GLOBAL AUTH GATE ─────────────────────────────────────────────────────────
// Every /api/* endpoint requires a valid JWT, EXCEPT an explicit allow-list of
// endpoints that must stay public: auth entry points (register/login/verify),
// signature-verified payment webhooks, and email-list subscribe/unsubscribe
// flows that are opened from an email by users who are not (yet) logged in.
// This closes the audit's #1 critical: intelligence data was world-readable.
const PUBLIC_API = new Set<string>([
  '/api/auth/register',
  '/api/auth/login',
  '/api/auth/verify-email',
  '/api/auth/unsubscribe',
  '/api/subscribe',
  '/api/v2/payments/webhook/tbank',
  '/api/v2/payments/webhook/cryptomus',
]);
app.use((req: any, res: any, next: any) => {
  if (!req.path || !req.path.startsWith('/api')) return next();
  if (PUBLIC_API.has(req.path)) return next();
  return requireAuth(req, res, next);
});

// API Routes
// Paginated: returning the whole corpus (up to MAX_NEWS) on a 20 s client poll
// meant ~5.7 MB per request / ~1 GB per user per hour.
app.get('/api/news', (req: any, res: any) => {
  const total = (globalNews as any[]).length;
  const limit = Math.min(1000, Math.max(1, parseInt(req.query.limit, 10) || 300));
  const offset = Math.max(0, parseInt(req.query.offset, 10) || 0);
  const slice = (globalNews as any[]).slice(offset, offset + limit);
  res.json({
    status: systemStatus,
    news: slice,
    total,
    offset,
    limit,
    hasMore: offset + slice.length < total,
  });
});

// ── Source Registry + Source Health (PHASE 1) ──────────────────────────────
// Unified catalogue of every existing source (RSS / Telegram / Reddit / API
// collectors) — read-only, never mutates the original config arrays.
app.get('/api/sources', (req: any, res: any) => {
  const sources = getSourceRegistry().map((s) => ({ ...s, health: getSourceHealth(s.id) }));
  res.json({ status: 'ok', total: sources.length, sources });
});

app.get('/api/sources/health', (req: any, res: any) => {
  res.json({ status: 'ok', health: getAllSourceHealth() });
});

app.get('/api/sources/:id', (req: any, res: any) => {
  const s = getSourceById(req.params.id);
  if (!s) return res.status(404).json({ error: 'Source not found' });
  res.json({ ...s, health: getSourceHealth(s.id) });
});

app.get('/api/alerts', (req, res) => {
  res.json({ alerts: activeAlerts });
});

// Diagnostics: forces a test message to the configured channel and returns the
// raw Telegram API error so a silent channel can be debugged without digging
// through server logs. Guarded by ADMIN_SECRET to avoid abuse.
app.post('/api/telegram/test', diagnosticLimiter, express.json(), async (req: any, res: any) => {
  const secret = req.query.secret || req.body?.secret;
  if (secret !== ADMIN_SECRET) {
    return res.status(403).json({ error: 'Доступ запрещён' });
  }
  try {
    const result = await testTelegramConnection();
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ ok: false, error: err?.message || String(err) });
  }
});

app.post('/api/telegram/post-alert', alertPostLimiter, express.json(), async (req, res) => {
  const { alertId } = req.body;
  if (!alertId) {
    return res.status(400).json({ error: 'ID инцидента не указан' });
  }
  const alert = activeAlerts.find(a => a.id === alertId);
  if (!alert) {
    return res.status(404).json({ error: 'Инцидент не найден' });
  }

  try {
    const success = await sendAlertToTelegram(alert);
    if (success) {
      return res.json({ success: true, message: 'Инцидент успешно отправлен в Telegram-канал @theatis' });
    } else {
      if (!TELEGRAM_BOT_TOKEN) {
        return res.status(400).json({ 
          error: 'Ошибка конфигурации: TELEGRAM_BOT_TOKEN не установлен в секретах приложения. Пожалуйста, добавьте токен вашего Telegram-бота в настройки.' 
        });
      }
      return res.status(500).json({ 
        error: 'Не удалось отправить сообщение. Убедитесь, что ваш бот добавлен в канал @theatis в качестве Администратора с правами публикации сообщений.' 
      });
    }
  } catch (err: any) {
    return res.status(500).json({ error: `Внутренняя ошибка отправки: ${err.message || err}` });
  }
});

app.get('/api/analysis', (req, res) => {
  res.json({ reports: dailyReports });
});

// Unsubscribe. GET serves the confirmation page a human reaches from the footer link;
// POST is the RFC 8058 one-click path that Gmail/Yahoo call from the List-Unsubscribe header.
function doUnsubscribe(token: string): { ok: boolean; email?: string } {
  const email = verifyUnsubToken(token);
  if (!email) return { ok: false };
  for (let i = emailSubscribers.length - 1; i >= 0; i--) {
    if (emailSubscribers[i].email.toLowerCase() === email) emailSubscribers.splice(i, 1);
  }
  console.log(`[Unsubscribe] ${email} удалён из рассылки.`);
  return { ok: true, email };
}

app.post('/api/unsubscribe', (req: any, res: any) => {
  const token = String(req.query.t || req.body?.t || '');
  const { ok } = doUnsubscribe(token);
  return res.status(ok ? 200 : 400).json({ success: ok });
});

app.get('/api/unsubscribe', (req: any, res: any) => {
  const { ok, email } = doUnsubscribe(String(req.query.t || ''));
  const msg = ok
    ? `<h1>Вы отписаны</h1><p>Адрес <strong>${(email || '').replace(/[<>&]/g, '')}</strong> удалён из рассылки Aether Flow. Письма больше приходить не будут.</p>`
    : `<h1>Ссылка недействительна</h1><p>Возможно, вы уже отписались или ссылка повреждена при пересылке.</p>`;
  res.status(ok ? 200 : 400).type('html').send(
    `<!doctype html><html lang="ru"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width,initial-scale=1"><title>Aether Flow</title></head>` +
    `<body style="margin:0;background:#F0EEE9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#191B1F;">` +
    `<div style="max-width:520px;margin:14vh auto;padding:34px;background:#fff;border:1px solid #E3E0D8;">` +
    `<div style="height:4px;background:#8A6410;margin:-34px -34px 26px;"></div>${msg}` +
    `<p style="margin-top:22px;font-size:13px;color:#7A7F86;">Aether Flow · Continuous Intelligence</p>` +
    `</div></body></html>`
  );
});

// Proxy a real POST to the user's webhook URL so the browser avoids CORS
app.post('/api/webhook-test', webhookLimiter, async (req: any, res: any) => {
  const { url } = req.body;
  if (!url || typeof url !== 'string') return res.status(400).json({ error: 'URL required' });
  try {
    const parsed = new URL(url);
    const host = parsed.hostname;
    const isPrivate = ['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(host) ||
      /^(10\.|172\.(1[6-9]|2[0-9]|3[01])\.|192\.168\.)/.test(host);
    if (isPrivate) return res.status(400).json({ error: 'Private/localhost URLs not allowed' });
  } catch { return res.status(400).json({ error: 'Invalid URL' }); }

  const top = (globalNews as any[])[0];
  const payload = {
    event: 'theatis_test_signal',
    severity: top?.threatScore > 70 ? 'HIGH' : 'MEDIUM',
    title: top?.title || 'OSINT: Test geopolitical signal from Theatis platform',
    source: top?.source || 'Theatis Intelligence',
    threat_score: top?.threatScore ?? 65,
    region: top?.region ?? 'GLOBAL',
    delivered_at: new Date().toISOString(),
  };

  try {
    const result = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Theatis-Signature': 'test' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(6000),
    } as any);
    return res.json({ success: result.ok, status: result.status, payload });
  } catch (err: any) {
    return res.status(502).json({ error: err?.message || 'Delivery failed', payload });
  }
});

app.get('/api/debug', (req, res) => {
  const { secret } = req.query;
  if (secret !== ADMIN_SECRET) {
    return res.status(403).json({ error: 'Доступ запрещён' });
  }
  res.json({
    globalNewsCount: globalNews.length,
    emailQueue: emailQueue.length,
    sentCacheSize: sentMessagesCache.size,
    subscribers: emailSubscribers.length,
    targetChannels: [...targetChannels],
    systemStatus,
  });
});

app.post('/api/debug/trigger-email-dispatch', diagnosticLimiter, async (req: any, res: any) => {
  const secret = req.query.secret || req.body?.secret;
  if (secret !== ADMIN_SECRET) {
    return res.status(403).json({ error: 'Доступ запрещён' });
  }
  try {
    await processEmailQueue();
    res.json({ success: true, message: 'Рассылка писем запущена вручную. Проверьте статус отправки в кабинете.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message || err });
  }
});

app.post('/api/translate', async (req: any, res: any) => {
  const { texts, targetLang, srcLang } = req.body;
  if (!Array.isArray(texts)) {
    return res.status(400).json({ error: 'texts must be an array of strings' });
  }
  try {
    const translations = await translateBatch(texts, srcLang || 'auto', targetLang || 'ru');
    return res.json({ translations });
  } catch (err: any) {
    console.error('[Translation Endpoint Error]', err);
    return res.status(500).json({ error: 'Translation failed', details: err.message });
  }
});

app.post('/api/subscribe', subscribeLimiter, (req: any, res: any) => {
  const { email, channels } = req.body;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Введите корректный Email' });
  }
  if (!Array.isArray(channels) || !channels.length) {
    return res.status(400).json({ error: 'Укажите хотя бы один канал' });
  }

  const added: string[] = [];
  for (const ch of channels) {
    const clean = ch
      .replace('https://t.me/', '')
      .replace('@', '')
      .trim()
      .toLowerCase();
    if (!clean) continue;

    if (!emailSubscribers.some(s => s.email === email && s.channel === clean)) {
      emailSubscribers.push({ email, channel: clean });
      added.push(clean);
    }
    if (!targetChannels.has(clean)) {
      targetChannels.add(clean);
    }
  }

  return res.json({ success: true, added });
});

// Authentication and User Registration for email notifications
// Passwords are hashed with scrypt: a unique random 16-byte salt per user plus a
// 64-byte derived hash. No global pepper, no fast unsalted SHA-256 — a leaked
// database cannot be cracked with rainbow tables, and each password costs real CPU.
function hashPassword(password: string, _email?: string): string {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(password, salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  const salt = Buffer.from(parts[1], 'base64');
  const expected = Buffer.from(parts[2], 'base64');
  let actual: Buffer;
  try {
    actual = crypto.scryptSync(password, salt, 64);
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  return crypto.timingSafeEqual(actual, expected);
}

app.post('/api/auth/register', authLimiter, async (req: any, res: any) => {
  const { email, password, channels } = req.body;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return res.status(400).json({ error: 'Введите корректный Email' });
  }
  if (!password || password.length < 6) {
    return res.status(400).json({ error: 'Пароль должен быть не менее 6 символов' });
  }

  const cleanEmail = email.trim().toLowerCase();

  // Check both DB and in-memory cache (DB first; fallback to array when SQLite unavailable).
  const existsInDb = userDb.isAvailable() ? userDb.emailExists(cleanEmail) : false;
  if (existsInDb || registeredUsers.some(u => u.email === cleanEmail)) {
    return res.status(400).json({ error: 'Пользователь с таким Email уже зарегистрирован' });
  }

  const cleanChs: string[] = [];
  if (Array.isArray(channels)) {
    for (const ch of channels) {
      const clean = ch.replace('https://t.me/', '').replace('@', '').trim().toLowerCase();
      if (clean && !cleanChs.includes(clean)) cleanChs.push(clean);
    }
    // Paid tier allows monitoring up to MAX_USER_CHANNELS of the user's own channels.
    if (cleanChs.length > MAX_USER_CHANNELS) cleanChs.length = MAX_USER_CHANNELS;
  }

  const passwordHash = hashPassword(password, cleanEmail);
  const isAdmin = ADMIN_EMAILS.includes(cleanEmail);
  const newUser = { email: cleanEmail, passwordHash, channels: cleanChs, registeredAt: new Date().toISOString(), isPremium: false, plan: 'free', emailVerified: false };

  // Persist to SQLite; keep in-memory array as runtime cache.
  if (userDb.isAvailable()) {
    userDb.insert(newUser);
  } else {
    registeredUsers.push(newUser);
  }

  // User channels are PRIVATE: they are harvested only by the forwarding service
  // for that user's own email. They are intentionally NOT added to the global
  // feed (targetChannels) or the public digest (emailSubscribers).

  // Real email verification: send a confirmation link (non-fatal if transport
  // is unconfigured — the account already exists and can be verified later).
  try {
    const vt = signEmailToken(cleanEmail);
    const verifyUrl = `${PUBLIC_BASE_URL}/api/auth/verify-email?t=${encodeURIComponent(vt)}`;
    await sendVerificationEmail(cleanEmail, verifyUrl);
  } catch (mailErr: any) {
    console.warn('[Auth] Не удалось отправить письмо верификации:', mailErr?.message || mailErr);
  }

  const token = signJwt({ email: cleanEmail, isAdmin });
  return res.json({
    success: true,
    token,
    user: { email: newUser.email, channels: newUser.channels, registeredAt: newUser.registeredAt, isAdmin, isPremium: false, plan: newUser.plan || 'free', emailVerified: false },
  });
});

app.post('/api/auth/login', authLimiter, (req: any, res: any) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: 'Введите Email и пароль' });
  }

  const cleanEmail = email.trim().toLowerCase();
  // Prefer SQLite; fall back to in-memory array.
  const user = userDb.isAvailable()
    ? userDb.findByEmail(cleanEmail)
    : registeredUsers.find(u => u.email === cleanEmail) || null;

  if (!user) {
    return res.status(401).json({ error: 'Пользователь не найден' });
  }
  if (!verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Неверный пароль' });
  }

  const isAdmin = ADMIN_EMAILS.includes(cleanEmail);
  const token = signJwt({ email: cleanEmail, isAdmin });
  return res.json({
    success: true,
    token,
    user: { email: user.email, channels: user.channels, registeredAt: user.registeredAt, isAdmin, isPremium: !!(user as any).isPremium, plan: (user as any).plan || 'free', emailVerified: !!(user as any).emailVerified },
  });
});

// Returns current user profile — validates the JWT; safe to call on page reload.
// isPremium is read from the server record, never trusted from the client — see
// setPremiumForEmail, which only the verified payment webhooks are allowed to call.
app.get('/api/auth/me', requireAuth, (req: any, res: any) => {
  const cleanEmail: string = req.user.email;
  const user = userDb.isAvailable()
    ? userDb.findByEmail(cleanEmail)
    : registeredUsers.find(u => u.email === cleanEmail) || null;
  if (!user) {
    return res.status(404).json({ error: 'Пользователь не найден' });
  }
  return res.json({ email: user.email, channels: user.channels, registeredAt: user.registeredAt, isAdmin: req.user.isAdmin, isPremium: !!(user as any).isPremium, plan: (user as any).plan || 'free', emailVerified: !!(user as any).emailVerified });
});

// Email verification link from the registration message. Marks the address
// confirmed in both SQLite and the in-memory cache, then shows a plain page.
app.get('/api/auth/verify-email', (req: any, res: any) => {
  const token = req.query.t as string;
  const email = verifyEmailToken(token || '');
  if (!email) {
    return res.status(400).type('html').send(
      `<!doctype html><html lang="ru"><head><meta charset="utf-8"><title>Aether Flow</title></head>` +
      `<body style="margin:0;background:#F0EEE9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#191B1F;">` +
      `<div style="max-width:480px;margin:16vh auto;padding:32px;background:#fff;border:1px solid #E3E0D8;text-align:center;">` +
      `<h1 style="font-size:20px;margin:0 0 12px;">Ссылка недействительна</h1>` +
      `<p style="font-size:14px;color:#7A7F86;">Ссылка подтверждения устарела или повреждена. Попробуйте зарегистрироваться заново.</p>` +
      `</div></body></html>`
    );
  }

  if (userDb.isAvailable()) userDb.setEmailVerified(email, true);
  const mem = registeredUsers.find(u => u.email === email);
  if (mem) mem.emailVerified = true;

  return res.type('html').send(
    `<!doctype html><html lang="ru"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Aether Flow</title></head>` +
    `<body style="margin:0;background:#F0EEE9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#191B1F;">` +
    `<div style="max-width:480px;margin:16vh auto;padding:34px;background:#fff;border:1px solid #E3E0D8;text-align:center;">` +
    `<div style="height:4px;background:#7C4DD6;margin:-34px -34px 26px;"></div>` +
    `<h1 style="font-size:20px;margin:0 0 12px;">Email подтверждён</h1>` +
    `<p style="font-size:14px;color:#3A3A3A;">Адрес <strong>${email}</strong> успешно подтверждён. Можете закрыть эту вкладку и войти в систему.</p>` +
    `</div></body></html>`
  );
});

/**
 * Per-user forwarding status for the Cabinet. Shows how many of the user's
 * private-channel messages are queued and when the last email went out. The
 * 8-minute cadence and 50-channel ceiling are surfaced so the UI can explain
 * the product promise ("1 сообщение каждые 8 минут") without hardcoding it.
 */
app.get('/api/forwarding/status', requireAuth, (req: any, res: any) => {
  const cleanEmail: string = req.user.email;
  const user = userDb.isAvailable()
    ? userDb.findByEmail(cleanEmail)
    : registeredUsers.find(u => u.email === cleanEmail) || null;
  if (!user) return res.status(404).json({ error: 'Пользователь не найден' });

  const q = userForwardQueues.get(cleanEmail);
  return res.json({
    isPremium: !!user.isPremium,
    channels: (user.channels || []).length,
    maxChannels: MAX_USER_CHANNELS,
    queued: q ? q.queue.length : 0,
    lastSentAt: q ? q.lastSentAt : 0,
    intervalMinutes: 8,
  });
});

// Requires a valid Bearer JWT — user may only update their own channels.
app.post('/api/auth/update-channels', requireAuth, (req: any, res: any) => {
  const cleanEmail: string = req.user.email;
  const { channels } = req.body;

  const user = userDb.isAvailable()
    ? userDb.findByEmail(cleanEmail)
    : registeredUsers.find(u => u.email === cleanEmail) || null;
  if (!user) {
    return res.status(404).json({ error: 'Пользователь не найден' });
  }

  const cleanChs: string[] = [];
  if (Array.isArray(channels)) {
    for (const ch of channels) {
      const clean = ch.replace('https://t.me/', '').replace('@', '').trim().toLowerCase();
      if (clean && !cleanChs.includes(clean)) cleanChs.push(clean);
    }
    // Paid tier allows monitoring up to MAX_USER_CHANNELS of the user's own channels.
    if (cleanChs.length > MAX_USER_CHANNELS) cleanChs.length = MAX_USER_CHANNELS;
  }

  if (userDb.isAvailable()) {
    userDb.updateChannels(cleanEmail, cleanChs);
  } else {
    const mem = registeredUsers.find(u => u.email === cleanEmail);
    if (mem) mem.channels = cleanChs;
  }

  // User channels are PRIVATE (see register handler): update only the stored
  // channel list. We no longer push them into the global feed or public digest.

  return res.json({ success: true, channels: cleanChs });
});

// Real-time risk metrics computed from globalNews by category.
app.get('/api/risks', (req: any, res: any) => {

  const CATEGORY_KEYWORDS: Record<string, string[]> = {
    'Финансы':        ['экономика','банк','санкц','swift','валют','инфляц','рынок','торговл','finance','bank','sanction','inflation','market','trade','gdp','forex'],
    'Инфраструктура': ['трубопровод','кабель','энергетика','электросеть','газопровод','pipeline','cable','grid','power','infrastructure','sabotage','subsea'],
    'Кибербезопасность': ['кибер','хакер','взлом','малварь','ddos','вирус','шифровальщик','утечка','cyber','hack','malware','ransomware','phishing','exploit','breach'],
    'Геополитика':    ['военн','удар','наступл','ракет','troops','missile','offensive','strike','battalion','drone','бпла','фронт','кризис','дипломат','summit','crisis'],
  };

  // Bounded sample for corroboration — the scorer is O(corpus) per item.
  const corroborationSample = (globalNews as any[]).slice(0, 150);

  const risks = Object.entries(CATEGORY_KEYWORDS).map(([category, keywords]) => {
    const items = globalNews.filter(item => {
      const text = `${item.title} ${item.summary || ''}`.toLowerCase();
      return keywords.some(kw => text.includes(kw));
    });

    if (items.length === 0) {
      return { category, probability: 'LOW' as const, trend: 'STABLE' as const, avgThreat: 0, signalCount: 0 };
    }

    const avgThreat = Math.round(
      items.slice(0, 30).reduce((s: number, i: any) => s + computeThreatMetrics(i, corroborationSample).threatScore, 0) / Math.min(30, items.length)
    );

    const probability: 'HIGH' | 'MEDIUM' | 'LOW' =
      avgThreat >= 60 ? 'HIGH' : avgThreat >= 35 ? 'MEDIUM' : 'LOW';

    const fc = forecastTrajectory(items.slice(0, 200));
    const trend: 'RISING' | 'STABLE' | 'FALLING' =
      fc.direction === 'escalating' ? 'RISING' : fc.direction === 'de-escalating' ? 'FALLING' : 'STABLE';

    const topHeadline = items[0]?.title;
    return { category, probability, trend, avgThreat, signalCount: items.length, topHeadline };
  });

  return res.json({ risks, computedAt: new Date().toISOString(), corpus: globalNews.length });
});

/**
 * Live threat board: the actual highest-significance items in the corpus, with the
 * metrics the scoring engine computed for them.
 *
 * This exists because the "simulated threat list" on the risks screen was a fixed set
 * of four hand-written scenarios — only their probability/trend badges ever moved with
 * the data. Everything here is derived per request; nothing is authored.
 */
/**
 * Real per-item metrics, looked up by key.
 *
 * Fixes audit finding #1: `src/utils/intelligence.ts` used to synthesize
 * `alternativeSourcesCount` from `item.key.length % 7` and present it to the user as
 * "confirmed in N channels" — a fabricated corroboration claim. This endpoint runs the
 * real scorer (same `computeThreatMetrics` used by /api/threats and /api/risks) against
 * a bounded corpus sample and returns its actual `corroboratingCount` and rationale, so
 * the client can show a real number or admit it does not have one.
 */
app.get('/api/item-metrics', (req: any, res: any) => {
  const key = String(req.query.key || '');
  if (!key) return res.status(400).json({ error: 'key is required' });

  const item = (globalNews as any[]).find(n => n.key === key);
  if (!item) return res.status(404).json({ error: 'item not found in current corpus' });

  const sample = (globalNews as any[]).slice(0, 150);
  const m = computeThreatMetrics(item, sample);

  return res.json({
    key,
    threatScore: m.threatScore,
    probability: m.probability,
    cascadeEffect: m.cascadeEffect,
    confidence: m.confidence,
    scaleScore: m.scaleScore,
    corroboratingCount: m.corroboratingCount,
    rationale: m.rationale,
    sampleSize: sample.length,
    computedAt: new Date().toISOString(),
  });
});

/**
 * Probabilistic Intelligence layer (§0-1 of the upgrade brief).
 *
 * GET /api/forecast?key=<item.key>  — get or create the persisted forecast for
 * an item, applying a revision if new corpus evidence materially changed the
 * assessment since it was last computed. This is the ONLY place probability
 * is allowed to reach the client for an item — never a bare recomputation
 * with nothing recorded, which is what /api/item-metrics still does for the
 * threatScore/cascade family (those are unrelated, tier-2 severity metrics,
 * not probability forecasts, and are left alone here).
 */
app.get('/api/forecast', (req: any, res: any) => {
  if (!forecastDb.isAvailable()) {
    return res.status(503).json({ error: 'forecast storage unavailable (node:sqlite failed to open)' });
  }
  const key = String(req.query.key || '');
  if (!key) return res.status(400).json({ error: 'key is required' });

  const item = (globalNews as any[]).find(n => n.key === key);
  if (!item) return res.status(404).json({ error: 'item not found in current corpus' });

  const sample = (globalNews as any[]).slice(0, 150);
  const { forecast, revision, assessment } = getOrUpdateForecast(item, sample);

  return res.json({
    forecast,
    newRevision: revision,
    // Raw per-request assessment, exposed alongside the persisted record so the
    // §28 admin/debug view can show factor contributions even for a forecast
    // that did not cross the revision threshold this time (see engine.ts).
    debug: { probabilityFactors: assessment.probabilityFactors, confidenceComponents: assessment.confidenceComponents },
  });
});

app.get('/api/forecast/:id/history', (req: any, res: any) => {
  if (!forecastDb.isAvailable()) {
    return res.status(503).json({ error: 'forecast storage unavailable' });
  }
  const forecast = forecastDb.findById(req.params.id);
  if (!forecast) return res.status(404).json({ error: 'forecast not found' });

  const revisions = getForecastHistory(forecast.id);
  // The forecast's creation-time probability is either the first revision's
  // "previous" value (if it has since been revised) or simply its current
  // value (if nothing has changed since creation) — never re-derived from
  // baseline, which is a different number entirely (the prior, not a reading).
  const initialProbability = revisions.length > 0 ? revisions[0].previousProbability : forecast.probability;

  return res.json({
    forecast,
    // Full probability-over-time series, including the forecast's own creation
    // point, for the §8 Probability History chart.
    series: [
      { at: forecast.createdAt, probability: initialProbability, label: 'Создан' },
      ...revisions.map(r => ({ at: r.createdAt, probability: r.newProbability, label: r.reason })),
    ],
    revisions,
  });
});

app.get('/api/threats', (req: any, res: any) => {
  const limit = Math.min(40, Math.max(5, parseInt(req.query.limit, 10) || 12));
  const cutoff = Date.now() - 48 * 3600_000;

  const recent = (globalNews as any[]).filter(n => {
    const t = n._date || new Date(n.pubDate || n.publishedAt || 0).getTime();
    return t > cutoff;
  });
  const pool = recent.length >= limit ? recent : (globalNews as any[]);

  // computeThreatMetrics measures corroboration by comparing an item against the whole
  // corpus, so it is O(corpus) per call. Scoring 400 items against ~1500 was ~600k string
  // similarity passes and hung the request. Instead: rank cheaply first, then compute the
  // full metrics only for the shortlist, against a bounded corroboration sample.
  const cheapRank = (n: any) => {
    const t = `${n.title || ''} ${n.summary || ''}`.toLowerCase();
    let s = n.threatScore ?? 0;
    if (/удар|атак|взрыв|погиб|strike|attack|killed|missile|explosion/.test(t)) s += 25;
    if (/кризис|эскалац|crisis|escalat|sanction|санкц/.test(t)) s += 12;
    if (n.tier === 'S+' || n.tier === 'S') s += 10;
    return s;
  };

  const shortlist = [...pool]
    .sort((a, b) => cheapRank(b) - cheapRank(a))
    .slice(0, Math.min(40, pool.length));

  const corroborationSample = (globalNews as any[]).slice(0, 150);

  const scored = shortlist
    .map(item => ({ item, m: computeThreatMetrics(item, corroborationSample) }))
    .sort((a, b) => b.m.significance - a.m.significance)
    .slice(0, limit);

  const threats = scored.map(({ item, m }, idx) => ({
    rank: idx + 1,
    key: item.key,
    title: item.title,
    summary: item.summary || '',
    source: item.source,
    sourceUrl: item.sourceUrl,
    tier: item.tier,
    region: item.region ?? null,
    publishedAt: item.publishedAt ?? null,
    threatScore: m.threatScore,
    probability: m.probability,
    cascadeEffect: m.cascadeEffect,
    confidence: m.confidence,
    scaleScore: m.scaleScore,
    significance: Math.round(m.significance),
    // what actually drove the score — the engine already explains itself
    rationale: (m.rationale || []).map((r: any) => ({ label: r.label, value: r.value })),
  }));

  // forecastTrajectory compares a recent 6h window against the prior 6h one, so the
  // sample has to span at least 12h. Taking the 200 newest items gave it nothing older
  // than the current window and it correctly reported "insufficient data".
  const twelveHours = Date.now() - 12 * 3600_000;
  const inWindow = (globalNews as any[]).filter(n => {
    const t = n._date || new Date(n.pubDate || n.publishedAt || 0).getTime();
    return t > twelveHours;
  });
  // globalNews is newest-first, so a plain slice() would hand the scorer only the current
  // window and the prior one would come back empty. Stride-sample to keep the time spread.
  // forecastTrajectory rescores each item against the whole set it is given, so cost is
  // quadratic in the sample. 120 keeps the call well under a second.
  const CAP = 80;
  const stride = Math.max(1, Math.ceil(inWindow.length / CAP));
  const trajectorySample = inWindow.filter((_, i) => i % stride === 0).slice(0, CAP);
  const fc = forecastTrajectory(trajectorySample.length >= 6 ? trajectorySample : (globalNews as any[]).slice(0, 300));
  return res.json({
    threats,
    trajectory: {
      direction: fc.direction,
      severityDelta: fc.severityDelta,
      volumeDelta: fc.volumeDelta,
      reliability: fc.reliability,
      sampleSize: fc.sampleSize,
      text: fc.horizonText,
    },
    windowHours: recent.length >= limit ? 48 : null,
    corpus: (globalNews as any[]).length,
    computedAt: new Date().toISOString(),
  });
});

// Trajectory & Forecast Engine — rich, horizon-aware forecast model (STRATEGIC TЗ).
app.get('/api/trajectory', (req: any, res: any) => {
  const horizonMap: Record<string, number> = { '1h': 1, '6h': 6, '12h': 12, '24h': 24, '72h': 72, '7d': 168, '30d': 720 };
  const raw = String(req.query.horizon || '12h').toLowerCase();
  const horizonHours = horizonMap[raw] || 12;
  const lang: 'RU' | 'EN' = req.query.lang === 'en' ? 'EN' : 'RU';
  try {
    const forecast = buildTrajectoryForecast((globalNews as any[]), horizonHours, lang);
    return res.json(forecast);
  } catch (e: any) {
    return res.status(500).json({ error: String(e?.message || e) });
  }
});

// Entity Intelligence — corpus-driven entity resolution, baseline, velocity, significance.
app.get('/api/entities', (req: any, res: any) => {
  const lang: 'RU' | 'EN' = req.query.lang === 'en' ? 'EN' : 'RU';
  try {
    const data = buildEntityIntel((globalNews as any[]), lang);
    return res.json(data);
  } catch (e: any) {
    return res.status(500).json({ error: String(e?.message || e) });
  }
});

// ACH hypothesis probability from live corpus signal frequency.
app.get('/api/ach', (req: any, res: any) => {
  const HYPOTHESES = [
    { id: 'ach-1', keywords: ['кибер','cyber','hack','взлом','атак','attack','apt','malware','вредонос','scada','балтик','baltic','sabotage','диверси','exploit'] },
    { id: 'ach-2', keywords: ['сбой','failure','outage','отказ','ошибка','error','technical','firmware','прошивк','vendor','вендор'] },
    { id: 'ach-3', keywords: ['анонимн','anonymous','хактивист','hacktivist','протест','protest','ddos','ботнет','botnet'] }
  ];
  const BASE_WEIGHTS = [0.72, 0.19, 0.09];

  const counts = HYPOTHESES.map(h => ({
    id: h.id,
    count: (globalNews as any[]).filter(n => {
      const text = `${n.title} ${n.summary || n.description || ''}`.toLowerCase();
      return h.keywords.some(kw => text.includes(kw));
    }).length
  }));

  const total = counts.reduce((s, c) => s + c.count, 0);
  const probabilities: Record<string, number> = {};

  if (total >= 5) {
    const raw = counts.map((c, i) => BASE_WEIGHTS[i] * 0.4 + (c.count / total) * 0.6);
    const rawSum = raw.reduce((s, v) => s + v, 0);
    counts.forEach((c, i) => { probabilities[c.id] = Math.max(2, Math.round((raw[i] / rawSum) * 100)); });
    const pSum = Object.values(probabilities).reduce((s, v) => s + v, 0);
    probabilities['ach-1'] = Math.max(2, (probabilities['ach-1'] || 0) + (100 - pSum));
  } else {
    counts.forEach((c, i) => { probabilities[c.id] = Math.round(BASE_WEIGHTS[i] * 100); });
  }

  const uniqueSources = new Set((globalNews as any[]).map(n => n.source || '')).size;
  const recentCount = (globalNews as any[]).filter(n => Date.now() - new Date(n.pubDate || 0).getTime() < 6 * 3600_000).length;
  const cognitiveLoad = Math.min(98, Math.max(10, Math.round((uniqueSources / 80) * 50 + (recentCount / 200) * 50)));

  return res.json({ probabilities, cognitiveLoad, signalCounts: Object.fromEntries(counts.map(c => [c.id, c.count])), computedAt: new Date().toISOString() });
});

/**
 * Real process CPU share, sampled between calls.
 * process.cpuUsage() returns cumulative microseconds of CPU time; the delta
 * against the previous sample, divided by wall-clock elapsed time and core
 * count, gives an actual utilisation figure. This replaces StealthPanel's
 * `Math.round(10 + Math.random() * 15)`, which invented a plausible-looking
 * number every two seconds.
 */
let lastCpuSample = { usage: process.cpuUsage(), at: Date.now() };
let currentCpuPercent: number | null = null;

// Sampled on a fixed cadence rather than per-request: two requests arriving a
// few milliseconds apart cannot produce a meaningful delta, and returning null
// in that case made the figure flicker. The timer gives a stable, real reading.
setInterval(() => {
  const now = Date.now();
  const elapsedMs = now - lastCpuSample.at;
  if (elapsedMs <= 0) return;

  const delta = process.cpuUsage(lastCpuSample.usage);
  lastCpuSample = { usage: process.cpuUsage(), at: now };

  const cpuMs = (delta.user + delta.system) / 1000;
  const cores = Math.max(1, os.cpus().length);
  currentCpuPercent = Math.min(100, Math.max(0, Math.round((cpuMs / (elapsedMs * cores)) * 100)));
}, 5000).unref();

/** Last measured process CPU share; null only until the first sample lands. */
function sampleCpuPercent(): number | null {
  return currentCpuPercent;
}

// Real Node.js process metrics for StealthPanel disguise display
app.get('/api/system', (_req: any, res: any) => {
  const mem = process.memoryUsage();
  return res.json({
    memoryMB: Math.round(mem.heapUsed / 1048576),
    rssMemoryMB: Math.round(mem.rss / 1048576),
    heapTotalMB: Math.round(mem.heapTotal / 1048576),
    // null when two calls land too close together to measure honestly
    cpuPercent: sampleCpuPercent(),
    cpuCores: os.cpus().length,
    uptimeSeconds: Math.round(process.uptime()),
    newsCount: (globalNews as any[]).length,
    totalRawMessagesSeen: harvestStats.totalRawSeen,
    services: {
      telegram: (systemStatus as any).telegram,
      email: (systemStatus as any).email,
    }
  });
});

/**
 * Weak signals computed from the corpus: low-volume terms that are rising.
 * Replaces a hard-coded list of invented "detections" in the cognitive module.
 * Results are cached for a short TTL so repeated calls (and the overview's
 * parallel fetch) never trigger the scan more than once per minute.
 */
const weakSignalsCache = { at: 0, ttl: 60_000, data: null as any };
app.get('/api/weak-signals', (req: any, res: any) => {
  const limit = Math.min(12, Math.max(1, Number(req.query.limit) || 6));
  const now = Date.now();
  if (weakSignalsCache.data && now - weakSignalsCache.at < weakSignalsCache.ttl && weakSignalsCache.data.signals.length) {
    return res.json(weakSignalsCache.data);
  }
  try {
    const data = computeWeakSignals(limit);
    weakSignalsCache.data = data;
    weakSignalsCache.at = now;
    return res.json(data);
  } catch (err: any) {
    if (weakSignalsCache.data) return res.json(weakSignalsCache.data);
    return res.status(500).json({ error: 'weak-signal computation failed', details: err?.message || String(err) });
  }
});

/**
 * Real tracked botnet C2 infrastructure (abuse.ch Feodo Tracker).
 * Feeds the cyber map, which previously generated its entire content with
 * Math.random(). Aggregated by country so the client can size markers, plus a
 * bounded sample of individual hosts for the log panel.
 */
app.get('/api/cyber-c2', async (_req: any, res: any) => {
  try {
    const hosts = await feodoC2Collector.getHosts();

    const byCountry: Record<string, { total: number; online: number; malware: Record<string, number> }> = {};
    const byMalware: Record<string, number> = {};

    for (const h of hosts) {
      const c = byCountry[h.country] || (byCountry[h.country] = { total: 0, online: 0, malware: {} });
      c.total++;
      if (h.status === 'online') c.online++;
      c.malware[h.malware] = (c.malware[h.malware] || 0) + 1;
      byMalware[h.malware] = (byMalware[h.malware] || 0) + 1;
    }

    // Newest-first so the log shows currently relevant infrastructure.
    const online = hosts.filter(h => h.status === 'online');
    const sample = [...online, ...hosts.filter(h => h.status !== 'online')]
      .slice(0, 120)
      .map(h => ({ ip: h.ip, port: h.port, country: h.country, malware: h.malware, asName: h.asName, status: h.status, lastOnline: h.lastOnline }));

    return res.json({
      ...feodoC2Collector.getStatus(),
      totalHosts: hosts.length,
      onlineHosts: online.length,
      byCountry,
      byMalware,
      sample,
    });
  } catch (err: any) {
    return res.status(502).json({ error: 'C2 feed unavailable', details: err?.message || String(err) });
  }
});

// NASA FIRMS / ACLED / ADS-B items from live news corpus
app.get('/api/thermal', (_req: any, res: any) => {
  const items = (globalNews as any[])
    .filter(n => {
      const src = (n.source || '').toLowerCase();
      return src.includes('firms') || src.includes('acled') || src.includes('ads-b');
    })
    .slice(0, 20)
    .map(n => ({
      title: n.title || '',
      summary: n.summary || '',
      source: n.source || '',
      publishedAt: n.pubDate || n.publishedAt || null,
      threatScore: n.threatScore ?? null,
      region: n.region ?? null,
    }));
  return res.json({ items, computedAt: new Date().toISOString() });
});

// Live geopolitical hotspot scores derived from news corpus keyword frequency
app.get('/api/hotspots', (_req: any, res: any) => {
  const cutoff = Date.now() - 48 * 3600_000;
  const recent = (globalNews as any[]).filter(n => new Date(n.pubDate || 0).getTime() > cutoff);

  const countMatches = (keywords: string[]): number =>
    recent.filter(n => {
      const text = `${n.title || ''} ${n.summary || ''}`.toLowerCase();
      return keywords.some(kw => text.includes(kw));
    }).length;

  // Data-driven hotspot scoring: each region's cyber / military / supply scores are
  // derived purely from how many recent-corpus items match that region's keyword sets.
  // The previous version started every region from a hardcoded baseline ([89,96,91]…),
  // asserting a risk level with no supporting evidence — a fabricated floor. Now zero
  // matches honestly yields 0 ("no observed signal") instead of a confident-looking number.
  const score = (count: number): number => Math.min(99, Math.round(count * 3));

  const compute = (cyberKw: string[], milKw: string[], supplyKw: string[]) => {
    const cyber = score(countMatches(cyberKw));
    const military = score(countMatches(milKw));
    const supply = score(countMatches(supplyKw));
    const risk = Math.round((cyber + military + supply) / 3);
    return { cyber, military, supply, risk };
  };

  return res.json({
    hotspots: {
      'black-sea': compute(
        ['ukraine', 'black sea', 'cyber', 'espionage'],
        ['ukraine', 'black sea', 'naval', 'usv', 'azov', 'mariupol', 'military strike'],
        ['grain', 'ukraine', 'odessa', 'corridor', 'food supply']
      ),
      'baltic-arctic': compute(
        ['cyber', 'baltic', 'nordic', 'finland', 'estonia', 'latvia', 'apt'],
        ['baltic', 'arctic', 'nato', 'nordic', 'deployment', 'exercise'],
        ['balticconnector', 'undersea cable', 'pipeline', 'nordstream', 'energy']
      ),
      'suez-red-sea': compute(
        ['cyber', 'houthi', 'yemen', 'iran proxy'],
        ['houthi', 'red sea', 'tanker', 'attack', 'missile', 'drone strike', 'suez'],
        ['suez', 'red sea', 'shipping', 'container', 'cape of good hope', 'reroute']
      ),
      'taiwan-strait': compute(
        ['china', 'taiwan', 'cyber', 'apt', 'beijing hack', 'pla'],
        ['taiwan strait', 'pla', 'china military', 'naval exercise', 'aircraft carrier'],
        ['taiwan', 'semiconductor', 'tsmc', 'chip supply', 'blockade']
      ),
      'middle-east': compute(
        ['cyber', 'iran', 'saudi aramco', 'hack', 'apt34'],
        ['iran', 'hormuz', 'drone', 'uav', 'gulf attack', 'oil facility'],
        ['oil', 'petroleum', 'hormuz', 'aramco', 'sanctions', 'gulf supply']
      ),
    },
    corpusSize: recent.length,
    computedAt: new Date().toISOString(),
  });
});

// WAF Security Guard Middleware
// (WAF is now mounted globally on /api above — agent routes are covered there
// and additionally require a valid JWT via the global auth gate.)

// --- MCP (Model Context Protocol) Server Endpoint ---
app.post('/api/v2/mcp', async (req, res) => {
  try {
    const { method, params, id = 'mcp-req-1' } = req.body || {};

    if (method === 'tools/list') {
      return res.json({
        jsonrpc: '2.0',
        id,
        result: {
          tools: [
            {
              name: 'get_regional_threats',
              description: 'Get real-time OSINT intelligence and threat metrics for a specified region.',
              inputSchema: {
                type: 'object',
                properties: {
                  region: { type: 'string', description: 'Region code: RU, EU, APAC, ME, LATAM, USA, ALL' },
                  min_severity: { type: 'number', description: 'Filter severity score from 1 to 10' }
                },
                required: ['region']
              }
            },
            {
              name: 'get_live_telemetry',
              description: 'Get current system status, global threat index, active nodes, and satellite feeds.'
            }
          ]
        }
      });
    }

    if (method === 'tools/call') {
      const toolName = params?.name;
      const toolArgs = params?.arguments || {};

      if (toolName === 'get_regional_threats') {
        const intel = await fetchRegionalIntelligence(toolArgs.region || 'ALL', Number(toolArgs.min_severity || 1));
        return res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{ type: 'text', text: JSON.stringify(intel, null, 2) }]
          }
        });
      }

      if (toolName === 'get_live_telemetry') {
        // Derive real metrics from live state instead of hardcoded constants.
        const { computeThreatMetrics } = await import('./server/services/scoring');
        const avgThreat = globalNews.length > 0
          ? Math.round(globalNews.slice(0, 20).reduce((s, i) => s + computeThreatMetrics(i, globalNews).threatScore, 0) / Math.min(20, globalNews.length))
          : 0;
        return res.json({
          jsonrpc: '2.0',
          id,
          result: {
            content: [{
              type: 'text',
              text: JSON.stringify({
                timestamp: new Date().toISOString(),
                global_threat_index: avgThreat,
                active_nodes: [...(await import('./server/state')).targetChannels].length,
                news_corpus_size: globalNews.length,
                status: systemStatus.sync?.status === 'active_request' ? 'HARVESTING' : 'ACTIVE'
              }, null, 2)
            }]
          }
        });
      }
    }

    return res.status(400).json({ jsonrpc: '2.0', id, error: { code: -32601, message: 'Method not found' } });
  } catch (err: any) {
    return res.status(500).json({ jsonrpc: '2.0', error: { code: -32603, message: err?.message || 'Internal MCP error' } });
  }
});

// --- Agent Rate Limited API Endpoint ---
// THEATIS Intelligence Monitoring — sensory layer over the corpus.
app.use('/api/monitoring', monitoringRouter);

app.get('/api/v2/agent/regional-threats', async (req, res) => {
  const apiKey = (req.headers['x-api-key'] || req.headers['authorization'] || 'anonymous_agent') as string;
  const isAllowed = await rateLimitAgent(apiKey, 100, 60);

  if (!isAllowed) {
    return res.status(429).json({ error: 'Too Many Requests', message: 'Rate limit exceeded (100 req/min).' });
  }

  const region = (req.query.region as string) || 'ALL';
  const minSeverity = Number(req.query.min_severity || 1);
  const intel = await fetchRegionalIntelligence(region, minSeverity);

  // Apply honeytoken protection on dump
  intel.intelligence_feed = injectHoneytokens(intel.intelligence_feed);

  return res.json(intel);
});

// --- E-Commerce & Monetization Payment Endpoints ---

/**
 * Flips a user's premium flag. The ONLY callers are the two verified webhook handlers
 * below — this is what closes audit finding #9: previously the "Активировать подписку"
 * button called `setIsPremium(true)` directly in the browser and wrote to localStorage,
 * with no server involvement, so anyone could grant themselves premium from devtools
 * regardless of whether they paid. Now the flag lives in the user's DB row and a client
 * can only ever read it (via /api/auth/me), never set it.
 */
function setPlanForEmail(email: string, plan: string): void {
  const normalized = plan && plan !== 'free' ? plan : 'free';
  if (userDb.isAvailable()) {
    userDb.setPlan(email, normalized);
  } else {
    const mem = registeredUsers.find(u => u.email === email);
    if (mem) { mem.plan = normalized; mem.isPremium = normalized !== 'free'; }
  }
  console.log(`[Payments] ${email}: plan -> ${normalized}`);
}

// requireAuth: the account to credit comes from the caller's verified JWT, not a
// client-supplied `userEmail` field — the previous version trusted whatever email the
// request body claimed, so anyone could initiate (and, had the webhook credited by that
// field, complete) a "purchase" for an account that was not theirs.
app.post('/api/v2/payments/create-subscription', requireAuth, async (req: any, res: any) => {
  const userEmail: string = req.user.email;
  const { planTier = 'ANALYST_PRO', gateway = 'TBANK', amount = 2990, currency = 'RUB', returnUrl } = req.body || {};

  try {
    const result = await paymentController.createSubscriptionPayment({
      userId: userEmail,
      userEmail,
      planTier,
      gateway,
      amount,
      currency,
      returnUrl
    });

    // Track which account this order belongs to so the webhook — which only receives
    // gateway-assigned identifiers, never the app's own auth — can credit the right user.
    if (result.orderId) {
      userDb.createPendingPayment(result.orderId, userEmail, planTier);
    }

    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({ success: false, message: err?.message || 'Payment initiation failed.' });
  }
});

// Self-service downgrade. Unlike activation, this needs no gateway round-trip — revoking
// access doesn't move money — so it can flip the flag directly for the caller's own
// account (never anyone else's, since the email comes from the verified JWT).
app.post('/api/v2/payments/cancel-subscription', requireAuth, (req: any, res: any) => {
  setPlanForEmail(req.user.email, 'free');
  return res.json({ success: true });
});

app.post('/api/v2/payments/webhook/tbank', (req: any, res: any) => {
  const verification = paymentController.handleWebhook('TBANK', req.headers, req.body);
  if (!verification.verified) {
    return res.status(400).send('INVALID_SIGNATURE');
  }
  const orderId = String(req.body?.OrderId || '');
  const pending = userDb.getPendingPayment(orderId);
  // T-Bank's own payment Status field distinguishes a completed charge from other
  // lifecycle events (AUTHORIZED, REJECTED, ...) delivered to the same webhook URL.
  if (pending && req.body?.Status === 'CONFIRMED') {
    setPlanForEmail(pending.email, pending.planTier);
    userDb.deletePendingPayment(orderId);
  }
  return res.send('OK');
});

app.post('/api/v2/payments/webhook/cryptomus', (req: any, res: any) => {
  const verification = paymentController.handleWebhook('CRYPTOMUS', req.headers, req.body);
  if (!verification.verified) {
    return res.status(400).send('INVALID_SIGNATURE');
  }
  const orderId = String(req.body?.order_id || '');
  const pending = userDb.getPendingPayment(orderId);
  if (pending && req.body?.status === 'paid') {
    setPlanForEmail(pending.email, pending.planTier);
    userDb.deletePendingPayment(orderId);
  }
  return res.json({ status: 'success' });
});

// Setup Vite Dev Server / Static Asset Serving
async function setupVite() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }
}

// Start Cron Tasks and Listener
async function startServer() {
  // Restore registered users from SQLite into the in-memory array (used by email subscription logic).
  if (userDb.isAvailable()) {
    const stored = userDb.all();
    for (const u of stored) {
      if (!registeredUsers.some(r => r.email === u.email)) {
        registeredUsers.push(u);
        // User channels stay private — do NOT add them to the global feed/digest.
      }
    }
    console.log(`[UserDB] Loaded ${stored.length} users from SQLite.`);
  }

  await setupVite();

  // Schedule continuous queue worker (strictly throttled to 1 message every 5 minutes in processTelegramQueue)
  setInterval(() => {
    processTelegramQueue().catch(err => console.error('[Telegram Queue Worker error]', err));
  }, 10000);

  // NOTE: email deliberately has NO short-interval worker. It previously ran every 10 s
  // with no time gate, shipping one message per queue item — up to 360 emails per
  // subscriber per hour. Delivery is now schedule-driven (see the digest cron below).

  // Schedule cron tasks
  cron.schedule('*/5 * * * *', () => {
    console.log('[Cron] Запуск сбора новостей...');
    fullHarvest().then(() => {
      processTelegramQueue().catch(err => console.error('[Telegram error]', err));
      // Email is NOT sent here — the harvest only fills emailQueue, the digest cron drains it.
      // Severe signals may still break through, gated to one per hour inside sendCriticalAlert.
      sendCriticalAlert(globalNews.slice(0, 40)).catch(err => console.error('[Mail alert error]', err));
    }).catch(err => console.error('[Harvest error]', err));
    console.log('[Cron] Запуск автоматического анализа событий Telegram...');
    runAutomatedAlertAnalysis().catch(err => console.error('[Alert Analysis error]', err));
  });

  cron.schedule('0 0 * * *', () => {
    console.log('[Cron] Генерация ежедневного анализа...');
    generateDailyAnalysis().catch(err => console.error('[Analysis error]', err));
  });

  cron.schedule('*/30 * * * *', () => {
    console.log('[Cron] Очистка устаревших новостей...');
    cleanOldNews();
  });

  // Digest: three fixed sends a day, each draining everything accumulated since the last one.
  cron.schedule('0 9,15,21 * * *', () => {
    console.log('[Cron] Отправка почтовой сводки...');
    sendDigest().catch(err => console.error('[Mail digest error]', err));
  });

  // Polled every minute; processTelegramQueue itself gates to one message per 5-minute slot.
  // Polling at exactly */5 meant any scheduler jitter pushed `elapsed` just under the gate,
  // the slot was skipped, and the channel effectively posted once per 10 minutes.
  cron.schedule('* * * * *', () => {
    processTelegramQueue().catch(err => console.error('[Telegram error]', err));
    // Per-user Telegram→Email forwarding: harvests private channels and sends at
    // most one email per user every 8 minutes (see server/services/forwarding.ts).
    processForwarding().catch(err => console.error('[Forwarding error]', err));
  });

  // THEATIS Intelligence Monitoring: scan the live corpus against active monitor
  // queries every minute, then evaluate alert conditions. scan() is cheap after
  // the first pass (dedup via an in-memory seen-set), recompute only runs when a
  // new signal is matched, and evaluateAlerts() respects a 6h per-type cooldown.
  cron.schedule('* * * * *', () => {
    try { monitoringEngine.scan(); } catch (err) { console.error('[Monitor scan error]', err); }
    try { evaluateAlerts(); } catch (err) { console.error('[Monitor alert error]', err); }
  });

  app.listen(Number(PORT), '0.0.0.0', () => {
    console.log(`Aether Flow Intel server running on port ${PORT}`);
  });

  // Initial trigger
  (async () => {
    console.log('Первичный сбор и анализ...');
    try {
      await fullHarvest();

      // Collect from NASA FIRMS, ADS-B, and ACLED
      try {
        const firmsItems = await nasaFirmsCollector.fetchThermalAnomalies();
        const adsbItems = await adsbCollector.fetchSpecialAviation();
        const acledItems = await acledCollector.fetchConflictEvents();
        pipelineEngine.enqueue('SCRAPE_INGEST', { items: [...firmsItems, ...adsbItems, ...acledItems] });
      } catch (colErr) {
        console.warn('[Collectors Ingestion Warning]', colErr);
      }

      await processTelegramQueue();
      await processEmailQueue();
      await processForwarding();
      await runAutomatedAlertAnalysis();
      await generateDailyAnalysis();
      // First pass of the monitoring sensory layer over the freshly harvested corpus.
      monitoringEngine.scan();
      evaluateAlerts();
      console.log('Aether Flow Intel готов к работе.');
    } catch (err) {
      console.error('Ошибка инициализации данных:', err);
    }
  })();
}

startServer().catch(err => {
  console.error('Critical server crash:', err);
});
