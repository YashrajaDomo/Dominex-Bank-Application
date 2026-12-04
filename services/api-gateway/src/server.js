'use strict';
const express = require('express');
const { createProxyMiddleware } = require('http-proxy-middleware');
const rateLimit = require('express-rate-limit');
const { correlation, logger, errorBody, callService, notFoundHandler, errorHandler, als } = require('./common');

const S = {
  auth: process.env.AUTH_URL || 'http://auth-service:4001',
  customer: process.env.CUSTOMER_URL || 'http://customer-service:4002',
  account: process.env.ACCOUNT_URL || 'http://account-service:4003',
  transaction: process.env.TRANSACTION_URL || 'http://transaction-service:4004',
  notification: process.env.NOTIFICATION_URL || 'http://notification-service:4006',
  document: process.env.DOCUMENT_URL || 'http://document-service:4007',
  ai: process.env.AI_URL || 'http://ai-assistant-service:4008',
};
const PUBLIC = new Set(['/health', '/system/health', '/auth/register', '/auth/login']);
const ALLOWED_ORIGINS = (process.env.CORS_ORIGINS || 'http://localhost:3000,http://localhost:5173').split(',');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

// Clients must never be able to inject identity or internal headers.
app.use((req, _res, next) => { delete req.headers['x-user']; delete req.headers['x-internal-token']; next(); });
app.use(correlation());
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin && ALLOWED_ORIGINS.includes(origin)) {
    res.setHeader('access-control-allow-origin', origin);
    res.setHeader('vary', 'Origin');
    res.setHeader('access-control-allow-headers', 'authorization, content-type, x-correlation-id');
    res.setHeader('access-control-allow-methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('access-control-expose-headers', 'x-correlation-id');
  }
  res.setHeader('x-content-type-options', 'nosniff');
  res.setHeader('x-frame-options', 'DENY');
  res.setHeader('referrer-policy', 'no-referrer');
  if (req.method === 'OPTIONS') return res.status(204).end();
  next();
});

const limiter = (windowMs, limit, message) => rateLimit({
  windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false,
  keyGenerator: (req) => req.user?.sub || req.ip,
  handler: (req, res) => { logger.warn('rate limit exceeded', { path: req.path }); res.status(429).json(errorBody(req, 'RATE_LIMITED', message)); },
});
app.use(['/auth/login', '/auth/register'], limiter(60_000, Number(process.env.AUTH_RATE_LIMIT_PER_MINUTE || 20), 'Too many sign-in attempts. Please wait a minute.'));

// ---------- health ----------
app.get('/health', (req, res) => res.json({ status: 'healthy', service: 'api-gateway', timestamp: new Date().toISOString() }));
app.get('/system/health', async (req, res) => {
  const services = await Promise.all(Object.entries(S).map(async ([name, url]) => {
    const started = Date.now();
    try {
      const r = await fetch(`${url}/health`, { signal: AbortSignal.timeout(3000), headers: { 'x-correlation-id': req.correlationId } });
      const body = await r.json().catch(() => ({}));
      return { name: body.service || `${name}-service`, status: r.ok ? 'healthy' : 'unhealthy', latencyMs: Date.now() - started, checks: body.checks || {} };
    } catch {
      return { name: `${name}-service`, status: 'unreachable', latencyMs: Date.now() - started, checks: {} };
    }
  }));
  services.unshift({ name: 'api-gateway', status: 'healthy', latencyMs: 0, checks: {} });
  const ok = services.every((s) => s.status === 'healthy');
  res.status(ok ? 200 : 503).json({ status: ok ? 'healthy' : 'degraded', services, timestamp: new Date().toISOString() });
});

// ---------- authentication: token validated by auth-service (short cache to avoid a hop per request) ----------
const cache = new Map();
async function validate(token) {
  const hit = cache.get(token);
  if (hit && hit.until > Date.now()) return hit.user;
  const r = await callService(`${S.auth}/auth/validate`, { method: 'POST', body: { token }, timeoutMs: 3000 });
  const until = Math.min(Date.now() + 60_000, r.exp * 1000);
  if (cache.size > 5000) cache.clear();
  cache.set(token, { user: r.user, until });
  return r.user;
}

app.use(async (req, res, next) => {
  if (PUBLIC.has(req.path)) return next();
  if (req.path.startsWith('/internal') || /\/internal(\/|$)/.test(req.path)) return notFoundHandler(req, res);
  const token = (req.headers.authorization || '').replace(/^Bearer\s+/i, '').trim();
  if (!token) return res.status(401).json(errorBody(req, 'UNAUTHORIZED', 'Authentication required'));
  try {
    req.user = await validate(token);
    const store = als.getStore(); if (store) store.userId = req.user.sub;
    next();
  } catch (e) {
    const status = e.status === 401 ? 401 : (e.status || 503);
    res.status(status).json(errorBody(req, status === 401 ? 'UNAUTHORIZED' : e.code, e.message));
  }
});
app.use(limiter(60_000, Number(process.env.GATEWAY_RATE_LIMIT_PER_MINUTE || 300), 'Too many requests. Please slow down.'));

// ---------- routing ----------
function proxy(target, pathFilter, timeoutMs = 30_000) {
  return createProxyMiddleware({
    target, pathFilter, changeOrigin: true, proxyTimeout: timeoutMs, timeout: timeoutMs, xfwd: true,
    on: {
      proxyReq(proxyReq, req) {
        proxyReq.setHeader('x-correlation-id', req.correlationId);
        proxyReq.setHeader('x-internal-token', process.env.INTERNAL_SERVICE_TOKEN || '');
        if (req.user) proxyReq.setHeader('x-user', encodeURIComponent(JSON.stringify(req.user)));
        proxyReq.removeHeader('authorization');
      },
      error(err, req, res) {
        const timedOut = /timeout|ETIMEDOUT|ESOCKETTIMEDOUT/i.test(err.code || err.message);
        logger.error('proxy error', { target, path: req.path, error: err.code || err.message });
        if (!res.headersSent) {
          res.writeHead(timedOut ? 504 : 503, { 'content-type': 'application/json', 'x-correlation-id': req.correlationId });
          res.end(JSON.stringify(errorBody(req, timedOut ? 'UPSTREAM_TIMEOUT' : 'SERVICE_UNAVAILABLE', timedOut ? 'The service took too long to respond' : 'The service is temporarily unavailable')));
        }
      },
    },
  });
}
const under = (prefix) => (p) => p === prefix || p.startsWith(`${prefix}/`);

app.use(proxy(S.auth, under('/auth')));
app.use(proxy(S.customer, under('/customers')));
app.use(proxy(S.transaction, (p) => /^\/accounts\/[^/]+\/statement\/?$/.test(p)));
app.use(proxy(S.account, under('/accounts')));
app.use(proxy(S.transaction, under('/transactions')));
app.use(proxy(S.notification, under('/notifications')));
app.use(proxy(S.document, under('/documents'), 60_000));
app.use(proxy(S.ai, under('/ai'), 180_000));

app.use(notFoundHandler);
app.use(errorHandler);
app.listen(Number(process.env.PORT || 4000), () => logger.info('api-gateway listening', { port: process.env.PORT || 4000 }));
