// Shared runtime helpers. Each service keeps its OWN copy of this file (services/<name>/src/common.js)
// so that every microservice is an independent codebase. Source of truth: services/_template/common.js
'use strict';
const { AsyncLocalStorage } = require('node:async_hooks');
const { randomUUID } = require('node:crypto');

const SERVICE = process.env.SERVICE_NAME || 'service';
const als = new AsyncLocalStorage();

// ---------- structured logging (JSON lines, always tagged with the correlation id) ----------
function log(level, message, fields = {}) {
  const ctx = als.getStore() || {};
  const line = {
    ts: new Date().toISOString(),
    level,
    service: SERVICE,
    correlationId: ctx.correlationId,
    userId: ctx.userId,
    message,
    ...fields,
  };
  const out = JSON.stringify(line);
  if (level === 'error') console.error(out); else console.log(out);
}
const logger = {
  info: (m, f) => log('info', m, f),
  warn: (m, f) => log('warn', m, f),
  error: (m, f) => log('error', m, f),
};

// ---------- errors ----------
class AppError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}
const errors = {
  badRequest: (m, d) => new AppError(400, 'VALIDATION_ERROR', m, d),
  unauthorized: (m = 'Authentication required') => new AppError(401, 'UNAUTHORIZED', m),
  forbidden: (m = 'You do not have access to this resource') => new AppError(403, 'FORBIDDEN', m),
  notFound: (m = 'Resource not found', code = 'NOT_FOUND') => new AppError(404, code, m),
  conflict: (m, code = 'CONFLICT') => new AppError(409, code, m),
};

function errorBody(req, code, message, details) {
  return {
    error: { code, message, ...(details ? { details } : {}) },
    correlationId: req?.correlationId,
    timestamp: new Date().toISOString(),
  };
}

// ---------- express middleware ----------
function correlation() {
  return (req, res, next) => {
    const id = String(req.headers['x-correlation-id'] || randomUUID()).slice(0, 100);
    req.correlationId = id;
    res.setHeader('x-correlation-id', id);
    const user = parseUser(req);
    req.user = user;
    als.run({ correlationId: id, userId: user?.sub }, () => {
      const started = Date.now();
      res.on('finish', () => {
        if (req.path === '/health') return;
        logger.info('request', { method: req.method, path: req.originalUrl.split('?')[0], status: res.statusCode, durationMs: Date.now() - started });
      });
      next();
    });
  };
}

// The api-gateway validates the JWT and forwards the identity as x-user. Services only accept
// it together with the shared internal token, so direct calls that bypass the gateway are refused.
function parseUser(req) {
  try {
    if (!req.headers['x-user']) return null;
    return JSON.parse(decodeURIComponent(req.headers['x-user']));
  } catch { return null; }
}

function internalOnly() {
  const expected = process.env.INTERNAL_SERVICE_TOKEN;
  return (req, res, next) => {
    if (req.path === '/health') return next();
    if (!expected || req.headers['x-internal-token'] !== expected) {
      return res.status(401).json(errorBody(req, 'UNAUTHORIZED', 'Requests must come through the api-gateway'));
    }
    next();
  };
}

function requireUser(req, _res, next) {
  if (!req.user?.sub) return next(errors.unauthorized());
  next();
}
function requireRole(role) {
  return (req, _res, next) => {
    if (!req.user?.sub) return next(errors.unauthorized());
    if (req.user.role !== role) return next(errors.forbidden(`${role} role required`));
    next();
  };
}

const asyncHandler = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

function notFoundHandler(req, res) {
  res.status(404).json(errorBody(req, 'NOT_FOUND', `Route ${req.method} ${req.path} not found`));
}

// eslint-disable-next-line no-unused-vars
function errorHandler(err, req, res, _next) {
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json(errorBody(req, 'VALIDATION_ERROR', 'Request body is not valid JSON'));
  }
  if (err instanceof AppError) {
    if (err.status >= 500) logger.error(err.message, { code: err.code });
    return res.status(err.status).json(errorBody(req, err.code, err.message, err.details));
  }
  logger.error('unhandled error', { error: err.message, stack: err.stack?.split('\n').slice(0, 4).join(' | ') });
  res.status(500).json(errorBody(req, 'INTERNAL_ERROR', 'Something went wrong. Please try again.'));
}

// ---------- service-to-service HTTP with timeout + correlation propagation ----------
async function callService(url, { method = 'GET', body, user, timeoutMs = Number(process.env.HTTP_TIMEOUT_MS || 5000), headers = {} } = {}) {
  const ctx = als.getStore() || {};
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let res;
  try {
    res = await fetch(url, {
      method,
      signal: controller.signal,
      headers: {
        'content-type': 'application/json',
        'x-correlation-id': ctx.correlationId || randomUUID(),
        'x-internal-token': process.env.INTERNAL_SERVICE_TOKEN || '',
        ...(user ? { 'x-user': encodeURIComponent(JSON.stringify(user)) } : {}),
        ...headers,
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch (e) {
    const timedOut = e.name === 'AbortError';
    logger.warn('downstream call failed', { url, method, reason: timedOut ? 'timeout' : e.message });
    throw new AppError(timedOut ? 504 : 503, timedOut ? 'UPSTREAM_TIMEOUT' : 'SERVICE_UNAVAILABLE',
      timedOut ? 'A dependent service did not respond in time' : 'A dependent service is unavailable');
  } finally {
    clearTimeout(timer);
  }
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch { data = { raw: text }; }
  if (!res.ok) {
    const e = data?.error || {};
    throw new AppError(res.status, e.code || 'UPSTREAM_ERROR', e.message || `Downstream returned ${res.status}`, e.details);
  }
  return data;
}

// ---------- postgres ----------
function createDb() {
  const { Pool } = require('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  pool.on('error', (e) => logger.error('pg pool error', { error: e.message }));
  async function waitAndMigrate(sql) {
    for (let attempt = 1; attempt <= 30; attempt++) {
      try {
        await pool.query('SELECT 1');
        await pool.query(sql);
        logger.info('database ready');
        return;
      } catch (e) {
        logger.warn('database not ready, retrying', { attempt, error: e.message });
        await new Promise((r) => setTimeout(r, 2000));
      }
    }
    throw new Error('database unavailable');
  }
  async function tx(fn) {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (e) {
      await client.query('ROLLBACK').catch(() => {});
      throw e;
    } finally {
      client.release();
    }
  }
  return { pool, query: (...a) => pool.query(...a), tx, waitAndMigrate };
}

function healthRoute(app, checks = {}) {
  app.get('/health', async (req, res) => {
    const results = {};
    let ok = true;
    for (const [name, fn] of Object.entries(checks)) {
      try { await fn(); results[name] = 'up'; } catch (e) { results[name] = 'down'; ok = false; }
    }
    res.status(ok ? 200 : 503).json({ status: ok ? 'healthy' : 'unhealthy', service: SERVICE, checks: results, timestamp: new Date().toISOString() });
  });
}

function baseApp({ internal = true, jsonLimit = '1mb' } = {}) {
  const express = require('express');
  const app = express();
  app.disable('x-powered-by');
  app.use(correlation());
  if (internal) app.use(internalOnly());
  app.use(express.json({ limit: jsonLimit }));
  return app;
}

function finish(app, port, onReady) {
  app.use(notFoundHandler);
  app.use(errorHandler);
  const server = app.listen(port, () => {
    logger.info(`${SERVICE} listening`, { port });
    onReady?.();
  });
  const shutdown = () => { logger.info('shutting down'); server.close(() => process.exit(0)); setTimeout(() => process.exit(0), 5000).unref(); };
  process.on('SIGTERM', shutdown);
  process.on('SIGINT', shutdown);
  return server;
}

const money = (n) => Math.round(Number(n) * 100) / 100;

module.exports = {
  SERVICE, als, logger, AppError, errors, errorBody, correlation, internalOnly, requireUser, requireRole,
  asyncHandler, notFoundHandler, errorHandler, callService, createDb, healthRoute, baseApp, finish, money, randomUUID,
};
