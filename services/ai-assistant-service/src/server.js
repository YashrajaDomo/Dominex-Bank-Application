'use strict';
const { z } = require('zod');
const { baseApp, finish, asyncHandler, errors, logger, requireUser, requireRole, errorBody } = require('./common');
const { config } = require('./config');
const store = require('./store');
const vs = require('./vectorstore');
const ingest = require('./ingest');
const prompts = require('./prompts');
const A = require('./assistant');
const { costUsd } = require('./openai');

const app = baseApp();
app.get('/health', async (_req, res) => {
  const checks = { database: 'up', vectorDb: 'up', azureOpenAI: config.azure.configured ? 'configured' : 'not_configured', blobStorage: config.blob.configured ? 'configured' : 'not_configured' };
  try { await store.db.query('SELECT 1'); } catch { checks.database = 'down'; }
  try { await vs.ping(); } catch { checks.vectorDb = 'down'; }
  const ok = checks.database === 'up' && checks.vectorDb === 'up';
  res.status(ok ? 200 : 503).json({ status: ok ? 'healthy' : 'unhealthy', service: 'ai-assistant-service', checks });
});

// ---------------- per-user rate limit (sliding window) ----------------
const windows = new Map();
function rateLimited(userId, limit = config.limits.rateLimitPerMinute) {
  const now = Date.now();
  const hits = (windows.get(userId) || []).filter((t) => now - t < 60_000);
  if (hits.length >= limit) { windows.set(userId, hits); return Math.ceil((60_000 - (now - hits[0])) / 1000); }
  hits.push(now); windows.set(userId, hits);
  return 0;
}
setInterval(() => { const now = Date.now(); for (const [k, v] of windows) if (!v.some((t) => now - t < 60_000)) windows.delete(k); }, 60_000).unref();

async function guardedEntry(req, res, endpoint, message) {
  const ctx = A.createContext({ user: req.user, correlationId: req.correlationId, endpoint, input: null });
  const retryAfter = rateLimited(req.user.sub);
  if (retryAfter) {
    ctx.guardrails.outcome = 'rate_limited';
    ctx.maskedInput = message ? require('./guardrails').maskPII(message).masked.slice(0, 500) : null;
    await A.finalize(ctx, { type: 'error', answer: 'Too many requests', errorCode: 'AI_RATE_LIMITED' });
    res.setHeader('retry-after', String(retryAfter));
    res.status(429).json(errorBody(req, 'AI_RATE_LIMITED', `You can send ${config.limits.rateLimitPerMinute} assistant messages per minute. Please wait ${retryAfter}s.`));
    return null;
  }
  return ctx;
}

function validateMessage(message) {
  if (typeof message !== 'string' || !message.trim()) throw errors.badRequest('Please type a question');
  // LLM fundamentals: hard cap on input size (chars) — oversized questions are rejected, not silently truncated.
  if (message.length > config.limits.maxInputChars) {
    throw Object.assign(errors.badRequest(`Your message is ${message.length} characters; the limit is ${config.limits.maxInputChars}. Please shorten it.`), { code: 'INPUT_TOO_LONG' });
  }
  return message.trim();
}

const send = (res, r) => res.status(r.httpStatus).json(r.body);

app.post('/ai/chat', requireUser, asyncHandler(async (req, res) => {
  const message = validateMessage(req.body?.message);
  const accountId = typeof req.body?.accountId === 'string' ? req.body.accountId : undefined;
  const ctx = await guardedEntry(req, res, '/ai/chat', message);
  if (!ctx) return;
  const blocked = await A.inputGuards(ctx, message);
  if (blocked) return send(res, blocked);
  try {
    const { wantsTransactions } = require('./guardrails');
    if (wantsTransactions(ctx.maskedInput)) {
      ctx.endpoint = '/ai/chat#transactions';
      const count = Number((ctx.maskedInput.match(/\b(?:last|recent|latest)\s+(\d{1,2})\b/i) || [])[1]) || 3;
      return send(res, await A.explainTransactions(ctx, { message: ctx.maskedInput, accountId, count: Math.min(count, 10), forceTool: false }));
    }
    return send(res, await A.ragAnswer(ctx, ctx.maskedInput));
  } catch (e) {
    return send(res, await A.handleAiError(ctx, e));
  }
}));

app.post('/ai/explain-transactions', requireUser, asyncHandler(async (req, res) => {
  const b = z.object({ accountId: z.string().optional(), count: z.coerce.number().int().min(1).max(10).default(3) }).safeParse(req.body || {});
  if (!b.success) throw errors.badRequest(b.error.issues[0].message);
  const ctx = await guardedEntry(req, res, '/ai/explain-transactions', null);
  if (!ctx) return;
  ctx.maskedInput = `Explain my last ${b.data.count} transactions`;
  try {
    return send(res, await A.explainTransactions(ctx, { accountId: b.data.accountId, count: b.data.count, forceTool: true }));
  } catch (e) {
    return send(res, await A.handleAiError(ctx, e));
  }
}));

// ---------------- admin: ingestion ----------------
app.post('/ai/ingest', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const b = z.object({
    force: z.boolean().optional(),
    chunkSizeTokens: z.number().int().min(100).max(4000).optional(),
    chunkOverlapTokens: z.number().int().min(0).max(1000).optional(),
    collection: z.string().regex(/^[a-z0-9_]{3,60}$/).optional(),
  }).safeParse(req.body || {});
  if (!b.success) throw errors.badRequest(b.error.issues[0].message);
  if (!config.azure.configured) throw Object.assign(errors.badRequest('Azure OpenAI is not configured; embeddings cannot be created'), { status: 503, code: 'AI_NOT_CONFIGURED' });
  res.json(await ingest.ingestAll({ ...b.data, userId: req.user.sub }));
}));

app.get('/ai/ingest/status', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const coll = typeof req.query.collection === 'string' && /^[a-z0-9_]{3,60}$/.test(req.query.collection) ? req.query.collection : undefined;
  res.json(await ingest.status(coll));
}));

// ---------------- admin: governance ----------------
app.get('/ai/audit', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 50, 1), 500);
  const { rows } = await store.db.query('SELECT * FROM ai_audit_log ORDER BY ts DESC LIMIT $1', [limit]);
  res.json(rows.map((r) => ({
    id: r.id, timestamp: r.ts, userId: r.user_id, userRole: r.user_role, correlationId: r.correlation_id, endpoint: r.endpoint,
    promptVersion: r.prompt_version, model: r.model_deployment, embeddingModel: r.embedding_deployment,
    promptTokens: r.prompt_tokens, completionTokens: r.completion_tokens, totalTokens: r.total_tokens, embeddingTokens: r.embedding_tokens,
    estimatedCostUsd: Number(r.estimated_cost_usd), sources: r.retrieved_sources, guardrailOutcome: r.guardrail_outcome,
    guardrails: r.guardrail_details, maskedInput: r.masked_input, answerPreview: r.answer_preview, responseType: r.response_type,
    confidence: r.confidence, escalated: r.escalated, toolCalls: r.tool_calls, params: r.params, latencyMs: r.latency_ms, errorCode: r.error_code,
  })));
}));

app.get('/ai/metrics', requireRole('ADMIN'), asyncHandler(async (_req, res) => {
  const { rows: [t] } = await store.db.query(`SELECT count(*)::int AS requests,
      count(*) FILTER (WHERE total_tokens > 0)::int AS model_requests,
      coalesce(sum(prompt_tokens),0)::int AS prompt, coalesce(sum(completion_tokens),0)::int AS completion,
      coalesce(sum(total_tokens),0)::int AS total, coalesce(sum(embedding_tokens),0)::int AS embedding,
      coalesce(avg(latency_ms) FILTER (WHERE total_tokens > 0),0)::int AS avg_latency
    FROM ai_audit_log WHERE endpoint <> 'eval'`);
  const { rows: outcomes } = await store.db.query(`SELECT guardrail_outcome AS outcome, count(*)::int AS n FROM ai_audit_log WHERE endpoint <> 'eval' GROUP BY 1 ORDER BY 2 DESC`);
  const { rows: byVersion } = await store.db.query(`SELECT prompt_version, count(*)::int AS n, avg(total_tokens)::int AS avg_tokens FROM ai_audit_log WHERE prompt_version IS NOT NULL AND endpoint <> 'eval' GROUP BY 1`);
  const usage = { promptTokens: t.prompt, completionTokens: t.completion, embeddingTokens: t.embedding };
  const total = costUsd(usage);
  res.json({
    requests: t.requests, modelRequests: t.model_requests,
    tokens: { prompt: t.prompt, completion: t.completion, total: t.total, embedding: t.embedding },
    avgTokensPerRequest: t.model_requests ? Math.round(t.total / t.model_requests) : 0,
    avgPromptTokens: t.model_requests ? Math.round(t.prompt / t.model_requests) : 0,
    avgCompletionTokens: t.model_requests ? Math.round(t.completion / t.model_requests) : 0,
    avgLatencyMs: t.avg_latency,
    estimatedCostUsd: Number(total.toFixed(6)),
    costPer1000QuestionsUsd: t.requests ? Number(((total / t.requests) * 1000).toFixed(4)) : 0,
    pricing: { ...config.pricing, unit: 'USD per 1M tokens', chatDeployment: config.azure.chatDeployment, embeddingDeployment: config.azure.embeddingDeployment },
    byOutcome: Object.fromEntries(outcomes.map((o) => [o.outcome, o.n])),
    byPromptVersion: byVersion.map((v) => ({ promptVersion: v.prompt_version, requests: v.n, avgTokens: v.avg_tokens })),
  });
}));

app.get('/ai/escalations', requireRole('ADMIN'), asyncHandler(async (_req, res) => {
  const { rows } = await store.db.query('SELECT * FROM escalations ORDER BY ts DESC LIMIT 200');
  res.json(rows.map((r) => ({ id: r.id, ticket: r.ticket, timestamp: r.ts, userId: r.user_id, correlationId: r.correlation_id, reason: r.reason, maskedQuestion: r.masked_question, status: r.status })));
}));

app.get('/ai/config', requireUser, (_req, res) => {
  res.json({
    configured: config.azure.configured, blobConfigured: config.blob.configured,
    chatDeployment: config.azure.chatDeployment || null, reasoningEffort: config.azure.reasoningEffort || null, samplingParameters: process.env.AZURE_OPENAI_OMIT_SAMPLING === 'true' ? 'omitted (model default)' : 'sent', embeddingDeployment: config.azure.embeddingDeployment || null, apiVersion: config.azure.apiVersion,
    rag: config.rag, generation: config.generation, limits: config.limits,
    prompts: { ragVersion: config.prompts.ragVersion, explainVersion: config.prompts.explainVersion, available: prompts.list() },
    vectorDb: { type: 'qdrant', collection: config.qdrant.collection }, blobContainer: config.blob.container, disclaimer: config.disclaimer,
  });
});

// ---------------- admin: experiment endpoint (one question, explicit overrides; audited as 'eval') ----------------
app.post('/ai/eval', requireRole('ADMIN'), asyncHandler(async (req, res) => {
  const b = z.object({
    message: z.string().min(1).max(config.limits.maxInputChars),
    mode: z.enum(['chat', 'explain']).default('chat'),
    accountId: z.string().optional(),
    overrides: z.object({
      promptVersion: z.union([z.string(), z.number()]).optional(), temperature: z.number().min(0).max(2).optional(), topP: z.number().min(0).max(1).optional(),
      maxTokens: z.number().int().min(16).max(4000).optional(), topK: z.number().int().min(1).max(20).optional(), threshold: z.number().min(0).max(1).optional(),
      collection: z.string().regex(/^[a-z0-9_]{3,60}$/).optional(), useRag: z.boolean().optional(), noEscalation: z.boolean().optional(),
      reasoningEffort: z.enum(['minimal', 'low', 'medium', 'high']).optional(),
    }).default({}),
  }).safeParse(req.body || {});
  if (!b.success) throw errors.badRequest(b.error.issues[0].message);
  const ctx = A.createContext({ user: req.user, correlationId: req.correlationId, endpoint: 'eval', input: null, params: { overrides: b.data.overrides } });
  let r = await A.inputGuards(ctx, b.data.message);
  if (!r) {
    try { r = await A.ragAnswer(ctx, ctx.maskedInput, { noEscalation: true, ...b.data.overrides }); } catch (e) { r = await A.handleAiError(ctx, e); }
  }
  res.status(r.httpStatus).json({ ...r.body, debug: ctx.debug, params: ctx.params });
}));

(async () => {
  await store.db.waitAndMigrate(store.MIGRATION);
  if (!config.azure.configured) logger.warn('Azure OpenAI is not configured: guardrails work, model calls will return AI_NOT_CONFIGURED');
  finish(app, config.port);
})().catch((e) => { logger.error('startup failed', { error: e.message }); process.exit(1); });
