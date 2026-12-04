'use strict';
const { z } = require('zod');
const { randomInt } = require('node:crypto');
const { baseApp, finish, createDb, healthRoute, asyncHandler, errors, logger, requireUser, callService, AppError, money, randomUUID } = require('./common');

const CUSTOMER_URL = process.env.CUSTOMER_URL || 'http://customer-service:4002';
const db = createDb();
const MIGRATION = `
CREATE TABLE IF NOT EXISTS accounts (
  id UUID PRIMARY KEY,
  account_number CHAR(12) NOT NULL UNIQUE,
  user_id UUID NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('SAVINGS','CURRENT')),
  nickname TEXT,
  holder_name TEXT NOT NULL,
  balance NUMERIC(14,2) NOT NULL DEFAULT 0 CHECK (balance >= 0),
  currency CHAR(3) NOT NULL DEFAULT 'INR',
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS accounts_user_idx ON accounts(user_id);
-- Idempotency ledger for balance movements requested by transaction-service.
CREATE TABLE IF NOT EXISTS balance_operations (
  idempotency_key TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);`;

const app = baseApp();
healthRoute(app, { database: () => db.query('SELECT 1') });

const toAccount = (r) => ({
  id: r.id, accountNumber: r.account_number, type: r.type, nickname: r.nickname, balance: Number(r.balance),
  currency: r.currency, status: r.status, holderName: r.holder_name, createdAt: r.created_at,
});
const maskName = (name) => name.split(/\s+/).map((p) => p[0] + '*'.repeat(Math.max(p.length - 1, 1))).join(' ');
const amountSchema = z.coerce.number().positive('Amount must be greater than zero').max(10_000_000, 'Amount exceeds the per-transaction limit')
  .refine((n) => Math.round(n * 100) === n * 100 || Math.abs(Math.round(n * 100) - n * 100) < 1e-6, 'At most 2 decimal places');
const isUuid = (s) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s);
function parse(schema, body) {
  const r = schema.safeParse(body || {});
  if (!r.success) throw errors.badRequest(r.error.issues[0].message, r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  return r.data;
}

async function loadOwned(id, user) {
  if (!isUuid(id)) throw errors.notFound('Account not found', 'ACCOUNT_NOT_FOUND');
  const { rows } = await db.query('SELECT * FROM accounts WHERE id=$1', [id]);
  if (!rows.length) throw errors.notFound('Account not found', 'ACCOUNT_NOT_FOUND');
  if (rows[0].user_id !== user.sub && user.role !== 'ADMIN') {
    logger.warn('cross-customer account access denied', { accountId: id });
    throw errors.forbidden('You can only access your own accounts');
  }
  return rows[0];
}

// ---------------- public (via gateway) ----------------
app.post('/accounts', requireUser, asyncHandler(async (req, res) => {
  const body = parse(z.object({ type: z.enum(['SAVINGS', 'CURRENT']), nickname: z.string().trim().max(40).optional() }), req.body);
  // Synchronous REST call with timeout: an account needs a customer profile.
  const profile = await callService(`${CUSTOMER_URL}/internal/customers/by-user/${req.user.sub}`).catch((e) => {
    if (e.status === 404) throw new AppError(409, 'PROFILE_REQUIRED', 'Create your customer profile before opening an account');
    throw e;
  });
  for (let attempt = 0; attempt < 5; attempt++) {
    const number = '5021' + String(randomInt(0, 1e8)).padStart(8, '0');
    const { rows } = await db.query(
      `INSERT INTO accounts (id,account_number,user_id,type,nickname,holder_name) VALUES ($1,$2,$3,$4,$5,$6)
       ON CONFLICT (account_number) DO NOTHING RETURNING *`,
      [randomUUID(), number, req.user.sub, body.type, body.nickname || null, profile.fullName]);
    if (rows.length) {
      logger.info('account opened', { accountId: rows[0].id, type: body.type });
      return res.status(201).json(toAccount(rows[0]));
    }
  }
  throw new AppError(500, 'ACCOUNT_NUMBER_EXHAUSTED', 'Could not allocate an account number');
}));

app.get('/accounts', requireUser, asyncHandler(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM accounts WHERE user_id=$1 ORDER BY created_at', [req.user.sub]);
  res.json(rows.map(toAccount));
}));

// Recipient confirmation before a transfer: returns only a masked holder name.
app.get('/accounts/lookup', requireUser, asyncHandler(async (req, res) => {
  const number = String(req.query.accountNumber || '').replace(/\s/g, '');
  if (!/^\d{12}$/.test(number)) throw errors.badRequest('Account number must be 12 digits');
  const { rows } = await db.query('SELECT * FROM accounts WHERE account_number=$1 AND status=$2', [number, 'ACTIVE']);
  if (!rows.length) throw errors.notFound('No active account with this number', 'ACCOUNT_NOT_FOUND');
  res.json({ accountNumber: number, type: rows[0].type, holderName: maskName(rows[0].holder_name), ownAccount: rows[0].user_id === req.user.sub });
}));

app.get('/accounts/:id', requireUser, asyncHandler(async (req, res) => {
  res.json(toAccount(await loadOwned(req.params.id, req.user)));
}));

// ---------------- internal (transaction-service only; the gateway never routes /internal) ----------------
async function replay(client, key) {
  // Serialise concurrent requests that share an idempotency key (e.g. a double click).
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [key]);
  const { rows } = await client.query('SELECT result FROM balance_operations WHERE idempotency_key=$1', [key]);
  return rows[0] ? { ...rows[0].result, replayed: true } : null;
}

app.post('/internal/postings', asyncHandler(async (req, res) => {
  const b = parse(z.object({
    key: z.string().min(8).max(100), kind: z.enum(['DEPOSIT', 'WITHDRAWAL']), accountId: z.string().uuid(),
    amount: amountSchema, userId: z.string().uuid(),
  }), req.body);
  const result = await db.tx(async (c) => {
    const prior = await replay(c, b.key);
    if (prior) return prior;
    const { rows } = await c.query('SELECT * FROM accounts WHERE id=$1 FOR UPDATE', [b.accountId]);
    const acc = rows[0];
    if (!acc) throw errors.notFound('Account not found', 'ACCOUNT_NOT_FOUND');
    if (acc.user_id !== b.userId) throw errors.forbidden('You can only use your own accounts');
    const delta = b.kind === 'DEPOSIT' ? b.amount : -b.amount;
    const newBalance = money(Number(acc.balance) + delta);
    if (newBalance < 0) throw new AppError(400, 'INSUFFICIENT_FUNDS', `Insufficient balance. Available: ₹${Number(acc.balance).toFixed(2)}`);
    await c.query('UPDATE accounts SET balance=$2 WHERE id=$1', [acc.id, newBalance]);
    const out = { accountId: acc.id, accountNumber: acc.account_number, balanceAfter: newBalance };
    await c.query('INSERT INTO balance_operations (idempotency_key,kind,result) VALUES ($1,$2,$3)', [b.key, b.kind, out]);
    return { ...out, replayed: false };
  });
  res.json(result);
}));

// Debit and credit happen in ONE database transaction with both rows locked (in a fixed order to avoid deadlocks).
app.post('/internal/transfers', asyncHandler(async (req, res) => {
  const b = parse(z.object({
    key: z.string().min(8).max(100), fromAccountId: z.string().uuid(), toAccountNumber: z.string().regex(/^\d{12}$/),
    amount: amountSchema, userId: z.string().uuid(),
  }), req.body);
  const result = await db.tx(async (c) => {
    const prior = await replay(c, b.key);
    if (prior) return prior;
    const { rows } = await c.query(
      'SELECT * FROM accounts WHERE id=$1 OR account_number=$2 ORDER BY id FOR UPDATE', [b.fromAccountId, b.toAccountNumber]);
    const from = rows.find((r) => r.id === b.fromAccountId);
    const to = rows.find((r) => r.account_number === b.toAccountNumber);
    if (!from) throw errors.notFound('Source account not found', 'ACCOUNT_NOT_FOUND');
    if (from.user_id !== b.userId) throw errors.forbidden('You can only transfer from your own account');
    if (!to || to.status !== 'ACTIVE') throw errors.notFound('Recipient account not found', 'RECIPIENT_NOT_FOUND');
    if (to.id === from.id) throw errors.badRequest('Source and destination accounts must be different');
    const fromBal = money(Number(from.balance) - b.amount);
    if (fromBal < 0) throw new AppError(400, 'INSUFFICIENT_FUNDS', `Insufficient balance. Available: ₹${Number(from.balance).toFixed(2)}`);
    const toBal = money(Number(to.balance) + b.amount);
    await c.query('UPDATE accounts SET balance=$2 WHERE id=$1', [from.id, fromBal]);
    await c.query('UPDATE accounts SET balance=$2 WHERE id=$1', [to.id, toBal]);
    const out = {
      from: { id: from.id, accountNumber: from.account_number, userId: from.user_id, holderName: from.holder_name, balanceAfter: fromBal },
      to: { id: to.id, accountNumber: to.account_number, userId: to.user_id, holderName: to.holder_name, balanceAfter: toBal },
    };
    await c.query('INSERT INTO balance_operations (idempotency_key,kind,result) VALUES ($1,$2,$3)', [b.key, 'TRANSFER', out]);
    return { ...out, replayed: false };
  });
  logger.info('transfer applied', { replayed: result.replayed });
  res.json(result);
}));

(async () => {
  await db.waitAndMigrate(MIGRATION);
  finish(app, Number(process.env.PORT || 4003));
})().catch((e) => { logger.error('startup failed', { error: e.message }); process.exit(1); });
