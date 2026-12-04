'use strict';
const { z } = require('zod');
const { baseApp, finish, createDb, healthRoute, asyncHandler, errors, logger, requireUser, callService, AppError, als, randomUUID } = require('./common');
const events = require('./events');

const ACCOUNT_URL = process.env.ACCOUNT_URL || 'http://account-service:4003';
const db = createDb();
const MIGRATION = `
CREATE TABLE IF NOT EXISTS transfers (
  id UUID PRIMARY KEY,
  request_id TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL,
  from_account_id UUID NOT NULL,
  from_account_number TEXT,
  to_account_number TEXT NOT NULL,
  amount NUMERIC(14,2) NOT NULL CHECK (amount > 0),
  description TEXT,
  status TEXT NOT NULL CHECK (status IN ('PENDING','COMPLETED','FAILED')),
  failure_code TEXT,
  failure_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);
CREATE TABLE IF NOT EXISTS ledger_entries (
  id UUID PRIMARY KEY,
  operation_id TEXT NOT NULL,
  account_id UUID NOT NULL,
  account_number TEXT NOT NULL,
  user_id UUID NOT NULL,
  type TEXT NOT NULL CHECK (type IN ('DEPOSIT','WITHDRAWAL','TRANSFER_OUT','TRANSFER_IN')),
  direction TEXT NOT NULL CHECK (direction IN ('CREDIT','DEBIT')),
  amount NUMERIC(14,2) NOT NULL,
  balance_after NUMERIC(14,2) NOT NULL,
  description TEXT,
  counterparty_account_number TEXT,
  reference TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT clock_timestamp(),
  UNIQUE (operation_id, account_id)
);
CREATE INDEX IF NOT EXISTS ledger_account_idx ON ledger_entries(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS ledger_user_idx ON ledger_entries(user_id, created_at DESC);
-- Transactional outbox: events are written in the same DB transaction as the business change,
-- then relayed to RabbitMQ asynchronously (the transfer API never waits for notification-service).
CREATE TABLE IF NOT EXISTS outbox (
  id UUID PRIMARY KEY,
  routing_key TEXT NOT NULL,
  payload JSONB NOT NULL,
  correlation_id TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  published_at TIMESTAMPTZ,
  attempts INT NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS outbox_pending_idx ON outbox(created_at) WHERE published_at IS NULL;`;

const app = baseApp();
healthRoute(app, { database: () => db.query('SELECT 1'), broker: async () => { if (!events.isConnected()) throw new Error('down'); } });

const amount = z.coerce.number().positive('Amount must be greater than zero').max(10_000_000, 'Amount exceeds the per-transaction limit')
  .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, 'At most 2 decimal places');
const description = z.string().trim().max(140).optional();
const requestId = z.string().trim().min(8, 'requestId must be at least 8 characters').max(100);
function parse(schema, body) {
  const r = schema.safeParse(body || {});
  if (!r.success) throw errors.badRequest(r.error.issues[0].message, r.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })));
  return r.data;
}
const ref = (prefix) => `${prefix}${Date.now().toString(36).toUpperCase()}${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
const toEntry = (r) => ({
  id: r.id, accountId: r.account_id, accountNumber: r.account_number, type: r.type, direction: r.direction,
  amount: Number(r.amount), balanceAfter: Number(r.balance_after), description: r.description,
  counterpartyAccountNumber: r.counterparty_account_number, reference: r.reference, createdAt: r.created_at,
});
const toTransfer = (t) => ({
  id: t.id, requestId: t.request_id, status: t.status, fromAccountId: t.from_account_id, fromAccountNumber: t.from_account_number,
  toAccountNumber: t.to_account_number, amount: Number(t.amount), description: t.description, createdAt: t.created_at, completedAt: t.completed_at,
});

// ---------------- deposit / withdraw ----------------
function cashHandler(kind) {
  return asyncHandler(async (req, res) => {
    const b = parse(z.object({ accountId: z.string().uuid('accountId must be a valid id'), amount, description, requestId: requestId.optional() }), req.body);
    const opId = `${kind === 'DEPOSIT' ? 'dep' : 'wdr'}:${req.user.sub}:${b.requestId || randomUUID()}`;
    const result = await callService(`${ACCOUNT_URL}/internal/postings`, {
      method: 'POST', body: { key: opId, kind, accountId: b.accountId, amount: b.amount, userId: req.user.sub },
    });
    const { rows } = await db.query(
      `INSERT INTO ledger_entries (id,operation_id,account_id,account_number,user_id,type,direction,amount,balance_after,description,reference)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       ON CONFLICT (operation_id, account_id) DO UPDATE SET operation_id=EXCLUDED.operation_id RETURNING *`,
      [randomUUID(), opId, result.accountId, result.accountNumber, req.user.sub, kind, kind === 'DEPOSIT' ? 'CREDIT' : 'DEBIT',
        b.amount, result.balanceAfter, b.description || (kind === 'DEPOSIT' ? 'Cash deposit' : 'Cash withdrawal'), ref(kind === 'DEPOSIT' ? 'DEP' : 'WDR')]);
    logger.info(`${kind.toLowerCase()} completed`, { accountId: result.accountId, amount: b.amount });
    res.status(result.replayed ? 200 : 201).json({ transaction: toEntry(rows[0]), balance: result.balanceAfter, replayed: !!result.replayed });
  });
}
app.post('/transactions/deposit', requireUser, cashHandler('DEPOSIT'));
app.post('/transactions/withdraw', requireUser, cashHandler('WITHDRAWAL'));

// ---------------- transfer (idempotent on requestId) ----------------
app.post('/transactions/transfer', requireUser, asyncHandler(async (req, res) => {
  const b = parse(z.object({
    fromAccountId: z.string().uuid('fromAccountId must be a valid id'),
    toAccountNumber: z.string().transform((s) => s.replace(/\s/g, '')).pipe(z.string().regex(/^\d{12}$/, 'Recipient account number must be 12 digits')),
    amount, description, requestId,
  }), req.body);

  // 1. Claim the requestId. A repeat of the same requestId never moves money twice.
  const inserted = await db.query(
    `INSERT INTO transfers (id,request_id,user_id,from_account_id,to_account_number,amount,description,status)
     VALUES ($1,$2,$3,$4,$5,$6,$7,'PENDING') ON CONFLICT (request_id) DO NOTHING RETURNING *`,
    [randomUUID(), b.requestId, req.user.sub, b.fromAccountId, b.toAccountNumber, b.amount, b.description || null]);
  let transfer = inserted.rows[0];
  if (!transfer) {
    transfer = (await db.query('SELECT * FROM transfers WHERE request_id=$1', [b.requestId])).rows[0];
    if (transfer.user_id !== req.user.sub || Number(transfer.amount) !== b.amount || transfer.from_account_id !== b.fromAccountId || transfer.to_account_number !== b.toAccountNumber) {
      throw errors.conflict('This requestId was already used for a different transfer', 'IDEMPOTENCY_KEY_REUSED');
    }
    if (transfer.status === 'COMPLETED') {
      logger.info('duplicate transfer request replayed', { transferId: transfer.id });
      return res.status(200).json({ transfer: toTransfer(transfer), balance: await currentBalance(transfer, req.user), replayed: true });
    }
    if (transfer.status === 'FAILED') throw new AppError(400, transfer.failure_code, transfer.failure_message);
    // PENDING: an earlier attempt was interrupted — safe to resume with the same idempotency key.
  }

  // 2. Atomic debit + credit in account-service (idempotent on the same key).
  let moved;
  try {
    moved = await callService(`${ACCOUNT_URL}/internal/transfers`, {
      method: 'POST', body: { key: `trf:${b.requestId}`, fromAccountId: b.fromAccountId, toAccountNumber: b.toAccountNumber, amount: b.amount, userId: req.user.sub },
    });
  } catch (e) {
    if (e.status && e.status < 500) {
      await db.query(`UPDATE transfers SET status='FAILED', failure_code=$2, failure_message=$3 WHERE id=$1 AND status='PENDING'`, [transfer.id, e.code, e.message]);
    }
    throw e; // 5xx/timeout leaves it PENDING so the client can safely retry with the same requestId
  }

  // 3. Ledger entries + status + outbox events in ONE local transaction.
  const cid = als.getStore()?.correlationId;
  const done = await db.tx(async (c) => {
    const reference = ref('TRF');
    const upd = await c.query(
      `UPDATE transfers SET status='COMPLETED', completed_at=now(), from_account_number=$2 WHERE id=$1 AND status='PENDING' RETURNING *`,
      [transfer.id, moved.from.accountNumber]);
    if (!upd.rows.length) return (await c.query('SELECT * FROM transfers WHERE id=$1', [transfer.id])).rows[0];
    const insert = `INSERT INTO ledger_entries (id,operation_id,account_id,account_number,user_id,type,direction,amount,balance_after,description,counterparty_account_number,reference)
                    VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) ON CONFLICT (operation_id, account_id) DO NOTHING`;
    await c.query(insert, [randomUUID(), transfer.id, moved.from.id, moved.from.accountNumber, moved.from.userId, 'TRANSFER_OUT', 'DEBIT', b.amount,
      moved.from.balanceAfter, b.description || `Transfer to ${moved.to.holderName.split(' ')[0]}`, moved.to.accountNumber, reference]);
    await c.query(insert, [randomUUID(), transfer.id, moved.to.id, moved.to.accountNumber, moved.to.userId, 'TRANSFER_IN', 'CREDIT', b.amount,
      moved.to.balanceAfter, b.description || `Transfer from ${moved.from.holderName.split(' ')[0]}`, moved.from.accountNumber, reference]);
    const base = { transferId: transfer.id, requestId: b.requestId, amount: b.amount, reference, occurredAt: new Date().toISOString() };
    await c.query('INSERT INTO outbox (id,routing_key,payload,correlation_id) VALUES ($1,$2,$3,$4),($5,$6,$7,$4)', [
      randomUUID(), 'transfer.completed', { ...base, eventId: randomUUID(), type: 'TRANSFER_COMPLETED', userId: moved.from.userId, fromAccountNumber: moved.from.accountNumber, toAccountNumber: moved.to.accountNumber }, cid,
      randomUUID(), 'transfer.received', { ...base, eventId: randomUUID(), type: 'TRANSFER_RECEIVED', userId: moved.to.userId, fromAccountNumber: moved.from.accountNumber, toAccountNumber: moved.to.accountNumber },
    ]);
    return upd.rows[0];
  });
  setImmediate(relayOutbox);
  logger.info('transfer completed', { transferId: done.id, amount: b.amount });
  res.status(201).json({ transfer: toTransfer(done), balance: moved.from.balanceAfter, replayed: false });
}));

async function currentBalance(transfer, user) {
  try { return (await callService(`${ACCOUNT_URL}/accounts/${transfer.from_account_id}`, { user })).balance; } catch { return null; }
}

// ---------------- statements ----------------
const dateParam = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Dates must be YYYY-MM-DD').optional();

app.get('/accounts/:id/statement', requireUser, asyncHandler(async (req, res) => {
  const q = parse(z.object({ from: dateParam, to: dateParam }), req.query);
  // Ownership is enforced by account-service (403 for another customer's account).
  const account = await callService(`${ACCOUNT_URL}/accounts/${encodeURIComponent(req.params.id)}`, { user: req.user });
  const params = [account.id];
  let where = 'account_id=$1';
  if (q.from) { params.push(q.from); where += ` AND created_at >= $${params.length}::date`; }
  if (q.to) { params.push(q.to); where += ` AND created_at < ($${params.length}::date + interval '1 day')`; }
  const { rows } = await db.query(`SELECT * FROM ledger_entries WHERE ${where} ORDER BY created_at DESC, id DESC LIMIT 1000`, params);
  const entries = rows.map(toEntry);
  let openingBalance = 0;
  if (entries.length) {
    const oldest = entries[entries.length - 1];
    openingBalance = Math.round((oldest.balanceAfter + (oldest.direction === 'CREDIT' ? -oldest.amount : oldest.amount)) * 100) / 100;
  } else if (q.from) {
    const prev = await db.query('SELECT balance_after FROM ledger_entries WHERE account_id=$1 AND created_at < $2::date ORDER BY created_at DESC LIMIT 1', [account.id, q.from]);
    openingBalance = prev.rows[0] ? Number(prev.rows[0].balance_after) : 0;
  }
  const closingBalance = entries.length ? entries[0].balanceAfter : openingBalance;
  res.json({
    account: { id: account.id, accountNumber: account.accountNumber, type: account.type, nickname: account.nickname, balance: account.balance },
    from: q.from || null, to: q.to || null, openingBalance, closingBalance,
    totals: {
      credits: entries.filter((e) => e.direction === 'CREDIT').reduce((s, e) => s + e.amount, 0),
      debits: entries.filter((e) => e.direction === 'DEBIT').reduce((s, e) => s + e.amount, 0),
    },
    entries,
  });
}));

app.get('/transactions/recent', requireUser, asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 10, 1), 50);
  const { rows } = await db.query('SELECT * FROM ledger_entries WHERE user_id=$1 ORDER BY created_at DESC LIMIT $2', [req.user.sub, limit]);
  res.json(rows.map(toEntry));
}));

// Used by ai-assistant-service's get_recent_transactions tool. The caller identity (x-user) is the
// authenticated customer; ownership is re-checked here so the tool can never read another customer's data.
app.get('/transactions/accounts/:id/recent', requireUser, asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 3, 1), 20);
  const account = await callService(`${ACCOUNT_URL}/accounts/${encodeURIComponent(req.params.id)}`, { user: req.user });
  if (account.userId && account.userId !== req.user.sub) throw errors.forbidden();
  const { rows } = await db.query('SELECT * FROM ledger_entries WHERE account_id=$1 AND user_id=$2 ORDER BY created_at DESC LIMIT $3', [account.id, req.user.sub, limit]);
  res.json({ account: { id: account.id, accountNumber: account.accountNumber, type: account.type, balance: account.balance }, entries: rows.map(toEntry) });
}));

// ---------------- outbox relay ----------------
let relaying = false;
async function relayOutbox() {
  if (relaying) return;
  relaying = true;
  try {
    await db.tx(async (c) => {
      const { rows } = await c.query('SELECT * FROM outbox WHERE published_at IS NULL ORDER BY created_at LIMIT 50 FOR UPDATE SKIP LOCKED');
      for (const row of rows) {
        try {
          await events.publish(row.routing_key, row.payload, row.correlation_id);
          await c.query('UPDATE outbox SET published_at=now(), attempts=attempts+1 WHERE id=$1', [row.id]);
          als.run({ correlationId: row.correlation_id }, () => logger.info('event published', { routingKey: row.routing_key, eventId: row.payload.eventId }));
        } catch (e) {
          await c.query('UPDATE outbox SET attempts=attempts+1 WHERE id=$1', [row.id]);
          logger.warn('event publish failed; will retry', { routingKey: row.routing_key, error: e.message });
          break;
        }
      }
    });
  } catch (e) {
    logger.warn('outbox relay error', { error: e.message });
  } finally {
    relaying = false;
  }
}

(async () => {
  await db.waitAndMigrate(MIGRATION);
  events.connect().catch(() => {});
  setInterval(relayOutbox, 2000).unref();
  finish(app, Number(process.env.PORT || 4004));
})().catch((e) => { logger.error('startup failed', { error: e.message }); process.exit(1); });
