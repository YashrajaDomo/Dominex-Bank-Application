'use strict';
const { baseApp, finish, createDb, healthRoute, asyncHandler, errors, logger, requireUser, randomUUID } = require('./common');
const events = require('./events');

const db = createDb();
const MIGRATION = `
CREATE TABLE IF NOT EXISTS notifications (
  id UUID PRIMARY KEY,
  event_id TEXT NOT NULL UNIQUE,
  user_id UUID NOT NULL,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'IN_APP',
  metadata JSONB,
  read BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS notifications_user_idx ON notifications(user_id, created_at DESC);`;

const app = baseApp();
healthRoute(app, { database: () => db.query('SELECT 1'), broker: async () => { if (!events.isConnected()) throw new Error('down'); } });

const inr = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(n);
const tail = (acc) => (acc ? `••${String(acc).slice(-4)}` : '');
const toNotification = (r) => ({ id: r.id, type: r.type, title: r.title, message: r.message, read: r.read, metadata: r.metadata, createdAt: r.created_at });

function render(routingKey, e) {
  switch (routingKey) {
    case 'transfer.completed':
      return { type: 'TRANSFER_COMPLETED', title: 'Transfer completed', message: `${inr(e.amount)} sent from ${tail(e.fromAccountNumber)} to ${tail(e.toAccountNumber)}. Ref ${e.reference}.` };
    case 'transfer.received':
      return { type: 'TRANSFER_RECEIVED', title: 'Money received', message: `${inr(e.amount)} credited to ${tail(e.toAccountNumber)} from ${tail(e.fromAccountNumber)}. Ref ${e.reference}.` };
    case 'user.login':
      return { type: 'LOGIN', title: 'New sign-in', message: `Your account was signed in at ${new Date(e.occurredAt).toUTCString()}. If this wasn't you, contact support.` };
    default:
      return null;
  }
}

async function handle(routingKey, e) {
  const n = render(routingKey, e);
  if (!n || !e.userId || !e.eventId) return logger.warn('ignored event', { routingKey });
  // event_id is UNIQUE, so redelivered messages never create duplicate notifications.
  const { rowCount } = await db.query(
    `INSERT INTO notifications (id,event_id,user_id,type,title,message,metadata) VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (event_id) DO NOTHING`,
    [randomUUID(), e.eventId, e.userId, n.type, n.title, n.message, { transferId: e.transferId, reference: e.reference }]);
  logger.info(rowCount ? 'notification recorded' : 'duplicate event ignored', { routingKey, eventId: e.eventId });
}

app.get('/notifications', requireUser, asyncHandler(async (req, res) => {
  const { rows } = await db.query('SELECT * FROM notifications WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100', [req.user.sub]);
  res.json(rows.map(toNotification));
}));

app.post('/notifications/read-all', requireUser, asyncHandler(async (req, res) => {
  const { rowCount } = await db.query('UPDATE notifications SET read=true WHERE user_id=$1 AND read=false', [req.user.sub]);
  res.json({ updated: rowCount });
}));

app.post('/notifications/:id/read', requireUser, asyncHandler(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.id)) throw errors.notFound('Notification not found');
  const { rows } = await db.query('UPDATE notifications SET read=true WHERE id=$1 AND user_id=$2 RETURNING *', [req.params.id, req.user.sub]);
  if (!rows.length) throw errors.notFound('Notification not found');
  res.json(toNotification(rows[0]));
}));

(async () => {
  await db.waitAndMigrate(MIGRATION);
  finish(app, Number(process.env.PORT || 4006));
  await events.consume('notification-service.events', ['transfer.*', 'user.login'], handle);
})().catch((e) => { logger.error('startup failed', { error: e.message }); process.exit(1); });
