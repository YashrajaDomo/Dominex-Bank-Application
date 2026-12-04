'use strict';
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { z } = require('zod');
const { baseApp, finish, createDb, healthRoute, asyncHandler, errors, logger, requireUser, randomUUID } = require('./common');
const events = require('./events');

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '2h';
if (!JWT_SECRET || JWT_SECRET.length < 16) {
  console.error('JWT_SECRET must be set (16+ characters)');
  process.exit(1);
}

const db = createDb();
const MIGRATION = `
CREATE TABLE IF NOT EXISTS users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('CUSTOMER','ADMIN')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);`;

const app = baseApp();
healthRoute(app, { database: () => db.query('SELECT 1') });

const toUser = (r) => ({ id: r.id, email: r.email, fullName: r.full_name, role: r.role, createdAt: r.created_at });
const sign = (u) => jwt.sign({ sub: u.id, email: u.email, role: u.role, name: u.full_name }, JWT_SECRET, { expiresIn: JWT_EXPIRES_IN, issuer: 'dominex-auth' });
const tokenResponse = (row) => ({ token: sign(row), tokenType: 'Bearer', expiresIn: JWT_EXPIRES_IN, user: toUser(row) });

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email('A valid email is required').max(200),
  password: z.string().min(8, 'Password must be at least 8 characters').max(128),
  fullName: z.string().trim().min(2, 'Full name is required').max(120),
});
const loginSchema = z.object({ email: z.string().trim().toLowerCase().email(), password: z.string().min(1) });

function parse(schema, body) {
  const r = schema.safeParse(body || {});
  if (!r.success) throw errors.badRequest(r.error.issues[0].message, r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  return r.data;
}

app.post('/auth/register', asyncHandler(async (req, res) => {
  const { email, password, fullName } = parse(registerSchema, req.body);
  const hash = await bcrypt.hash(password, 10);
  const { rows } = await db.query(
    `INSERT INTO users (id, email, password_hash, full_name, role) VALUES ($1,$2,$3,$4,'CUSTOMER')
     ON CONFLICT (email) DO NOTHING RETURNING *`, [randomUUID(), email, hash, fullName]);
  if (!rows.length) throw errors.conflict('An account with this email already exists', 'EMAIL_TAKEN');
  logger.info('user registered', { userId: rows[0].id });
  res.status(201).json(tokenResponse(rows[0]));
}));

app.post('/auth/login', asyncHandler(async (req, res) => {
  const { email, password } = parse(loginSchema, req.body);
  const { rows } = await db.query('SELECT * FROM users WHERE email=$1', [email]);
  const row = rows[0];
  // Same message for unknown user and wrong password (no account enumeration).
  if (!row || !(await bcrypt.compare(password, row.password_hash))) {
    logger.warn('login failed');
    throw Object.assign(errors.unauthorized('Invalid email or password'), { code: 'INVALID_CREDENTIALS' });
  }
  await db.query('UPDATE users SET last_login_at=now() WHERE id=$1', [row.id]);
  // Login event is fire-and-forget: login must not fail because the broker is down.
  events.publish('user.login', { eventId: randomUUID(), type: 'LOGIN', userId: row.id, occurredAt: new Date().toISOString() })
    .catch((e) => logger.warn('login event not published', { error: e.message }));
  logger.info('user logged in', { userId: row.id });
  res.json(tokenResponse(row));
}));

// Used by api-gateway to validate bearer tokens.
app.post('/auth/validate', asyncHandler(async (req, res) => {
  const token = req.body?.token;
  if (!token) throw errors.unauthorized();
  try {
    const claims = jwt.verify(token, JWT_SECRET, { issuer: 'dominex-auth' });
    res.json({ valid: true, user: { sub: claims.sub, email: claims.email, role: claims.role, name: claims.name }, exp: claims.exp });
  } catch (e) {
    throw errors.unauthorized(e.name === 'TokenExpiredError' ? 'Session expired, please sign in again' : 'Invalid token');
  }
}));

app.get('/auth/me', requireUser, asyncHandler(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM users WHERE id=$1', [req.user.sub]);
  if (!rows.length) throw errors.notFound('User not found');
  res.json({ user: toUser(rows[0]) });
}));

async function seedAdmin() {
  const email = (process.env.ADMIN_EMAIL || '').toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || !password) return logger.warn('ADMIN_EMAIL/ADMIN_PASSWORD not set; no admin seeded');
  const hash = await bcrypt.hash(password, 10);
  await db.query(
    `INSERT INTO users (id,email,password_hash,full_name,role) VALUES ($1,$2,$3,'Platform Administrator','ADMIN')
     ON CONFLICT (email) DO UPDATE SET role='ADMIN', password_hash=EXCLUDED.password_hash`, [randomUUID(), email, hash]);
  logger.info('admin user ensured', { email });
}

(async () => {
  await db.waitAndMigrate(MIGRATION);
  await seedAdmin();
  events.connect().catch(() => {});
  finish(app, Number(process.env.PORT || 4001));
})().catch((e) => { logger.error('startup failed', { error: e.message }); process.exit(1); });
