// RabbitMQ helper (topic exchange "bank.events"). Copied into services that publish or consume events.
'use strict';
const amqp = require('amqplib');
const { logger, als } = require('./common');

const EXCHANGE = 'bank.events';
let connection = null;
let channel = null;
let connecting = null;

async function connect() {
  if (channel) return channel;
  if (connecting) return connecting;
  connecting = (async () => {
    for (let attempt = 1; ; attempt++) {
      try {
        connection = await amqp.connect(process.env.RABBITMQ_URL);
        connection.on('close', () => { channel = null; connection = null; logger.warn('broker connection closed'); });
        connection.on('error', (e) => logger.warn('broker connection error', { error: e.message }));
        const ch = await connection.createConfirmChannel();
        await ch.assertExchange(EXCHANGE, 'topic', { durable: true });
        channel = ch;
        logger.info('connected to message broker');
        return ch;
      } catch (e) {
        logger.warn('broker not ready, retrying', { attempt, error: e.message });
        await new Promise((r) => setTimeout(r, Math.min(1000 * attempt, 5000)));
      }
    }
  })();
  try { return await connecting; } finally { connecting = null; }
}

async function publish(routingKey, payload, correlationId) {
  // Fail fast when the broker is down: callers (outbox relay) retry later instead of blocking.
  if (!channel) { connect().catch(() => {}); throw new Error('message broker not connected'); }
  const ch = channel;
  const cid = correlationId || als.getStore()?.correlationId;
  await new Promise((resolve, reject) => {
    ch.publish(EXCHANGE, routingKey, Buffer.from(JSON.stringify(payload)), {
      persistent: true,
      contentType: 'application/json',
      messageId: payload.eventId,
      correlationId: cid,
      headers: { 'x-correlation-id': cid },
    }, (err) => (err ? reject(err) : resolve()));
  });
}

// Durable queue + bindings; handler errors -> message is nacked to a dead-letter queue after retries.
async function consume(queue, bindings, handler) {
  const ch = await connect();
  await ch.assertQueue(`${queue}.dlq`, { durable: true });
  await ch.assertQueue(queue, { durable: true, deadLetterExchange: '', deadLetterRoutingKey: `${queue}.dlq` });
  for (const key of bindings) await ch.bindQueue(queue, EXCHANGE, key);
  await ch.prefetch(10);
  await ch.consume(queue, async (msg) => {
    if (!msg) return;
    const correlationId = msg.properties.correlationId || msg.properties.headers?.['x-correlation-id'];
    await als.run({ correlationId }, async () => {
      try {
        const payload = JSON.parse(msg.content.toString());
        await handler(msg.fields.routingKey, payload);
        ch.ack(msg);
      } catch (e) {
        logger.error('event handling failed', { routingKey: msg.fields.routingKey, error: e.message });
        ch.nack(msg, false, false);
      }
    });
  });
  // Consumers are simplest to recover by restarting (compose restart policy); unacked messages are redelivered.
  connection.on('close', () => { logger.error('broker connection lost; restarting consumer'); process.exit(1); });
  logger.info('consuming events', { queue, bindings });
}

const isConnected = () => !!channel;

module.exports = { connect, publish, consume, isConnected, EXCHANGE };
