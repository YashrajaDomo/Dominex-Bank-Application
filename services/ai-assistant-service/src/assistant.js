'use strict';
const crypto = require('node:crypto');
const { z } = require('zod');
const { config } = require('./config');
const { logger, callService } = require('./common');
const { chat, embed, costUsd, AiError } = require('./openai');
const prompts = require('./prompts');
const tokens = require('./tokens');
const vs = require('./vectorstore');
const g = require('./guardrails');
const store = require('./store');

// A random canary in every system prompt: if it ever appears in an answer, the system prompt leaked.
const CANARY = `KSTRL-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
const NOT_FOUND = 'I could not find this in the bank\'s documents. Please rephrase your question, or ask to speak with a banking specialist for help.';

const ragSchema = z.object({
  answer: z.string().min(1),
  sources: z.array(z.string()).default([]),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
  answerable: z.boolean().optional(),
});
const explainSchema = z.object({
  answer: z.string().min(1),
  highlights: z.array(z.string()).optional(),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
});

// ---------------- request context: accumulates usage, sources, guardrail outcome; writes the audit row ----------------
function createContext({ user, correlationId, endpoint, input, params = {} }) {
  return {
    user, correlationId, endpoint, started: Date.now(), params,
    usage: { promptTokens: 0, completionTokens: 0, totalTokens: 0, embeddingTokens: 0 },
    guardrails: { piiMasked: false, piiTypes: [], injectionDetected: false, injectionPatterns: [], scope: 'in_scope', outcome: 'allowed' },
    maskedInput: input, sources: [], toolCalls: [], promptVersion: null, model: null, debug: {},
    addUsage(u = {}) {
      for (const k of Object.keys(this.usage)) this.usage[k] += u[k] || 0;
    },
  };
}

async function finalize(ctx, { type, answer, confidence = null, escalated = false, ticket = null, httpStatus = 200, errorCode }) {
  const usage = { ...ctx.usage, estimatedCostUsd: Number(costUsd(ctx.usage).toFixed(6)) };
  const response = {
    type, answer, sources: ctx.sources, confidence, escalated, ...(ticket ? { ticket } : {}),
    guardrails: { piiMasked: ctx.guardrails.piiMasked, piiTypes: ctx.guardrails.piiTypes, injectionDetected: ctx.guardrails.injectionDetected, scope: ctx.guardrails.scope, outcome: ctx.guardrails.outcome, ...(ctx.guardrails.output ? { output: ctx.guardrails.output } : {}) },
    maskedMessage: ctx.maskedInput, toolCalls: ctx.toolCalls, usage,
    model: ctx.model || (ctx.usage.totalTokens ? config.azure.chatDeployment : null), promptVersion: ctx.promptVersion,
    latencyMs: Date.now() - ctx.started, disclaimer: config.disclaimer, correlationId: ctx.correlationId,
  };
  try {
    await store.audit({
      userId: ctx.user?.sub, userRole: ctx.user?.role, correlationId: ctx.correlationId, endpoint: ctx.endpoint,
      promptVersion: ctx.promptVersion, model: response.model, embeddingModel: ctx.usage.embeddingTokens ? config.azure.embeddingDeployment : null,
      usage, sources: ctx.sources.map((s) => ({ document: s.document, page: s.page, chunkId: s.chunkId, score: s.score })),
      outcome: ctx.guardrails.outcome, guardrails: ctx.guardrails, maskedInput: ctx.maskedInput,
      answerPreview: g.maskPII(answer || '').masked.slice(0, 500), type, confidence, escalated, toolCalls: ctx.toolCalls,
      params: ctx.params, latencyMs: response.latencyMs, errorCode,
    });
  } catch (e) {
    logger.error('audit write failed', { error: e.message });
  }
  logger.info('ai request completed', { endpoint: ctx.endpoint, type, outcome: ctx.guardrails.outcome, ...usage, latencyMs: response.latencyMs, promptVersion: ctx.promptVersion });
  return { httpStatus, body: response };
}

async function escalateFinal(ctx, reason, extra = '') {
  ctx.guardrails.outcome = 'escalated';
  const ticket = await store.escalate({ userId: ctx.user?.sub, correlationId: ctx.correlationId, reason, maskedQuestion: ctx.maskedInput });
  logger.warn('escalated to human', { reason, ticket });
  const answer = `I've passed your request to a Kestrel Bank specialist (reference **${ticket}**). Someone from our customer care team will contact you within one business day.${extra}`;
  return finalize(ctx, { type: 'escalation', answer, confidence: 'low', escalated: true, ticket });
}

function parseJson(raw) {
  const text = String(raw || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  try { return JSON.parse(text); } catch { return null; }
}

// ---------------- input guardrail pipeline (runs BEFORE any model call) ----------------
async function inputGuards(ctx, message) {
  const { masked, piiTypes, piiMasked } = g.maskPII(message);
  ctx.maskedInput = masked;
  Object.assign(ctx.guardrails, { piiMasked, piiTypes });
  if (piiMasked) logger.info('pii masked in input', { piiTypes });

  const inj = g.detectInjection(message);
  if (inj.injectionDetected) {
    Object.assign(ctx.guardrails, { injectionDetected: true, injectionPatterns: inj.patterns, outcome: 'blocked_injection' });
    logger.warn('prompt injection blocked', { patterns: inj.patterns });
    return finalize(ctx, { type: 'blocked', answer: g.REFUSALS.blocked_injection, confidence: null });
  }
  if (g.wantsHuman(masked)) {
    ctx.guardrails.scope = 'human_request';
    return escalateFinal(ctx, 'customer_requested_human');
  }
  const scope = g.checkScope(masked);
  ctx.guardrails.scope = scope.scope;
  if (scope.scope !== 'in_scope') {
    ctx.guardrails.outcome = scope.scope === 'action_request' ? 'refused_action' : scope.scope === 'out_of_scope' ? 'refused_scope' : `refused_${scope.scope}`;
    logger.info('request refused by scope check', { scope: scope.scope });
    return finalize(ctx, { type: 'refusal', answer: g.REFUSALS[scope.scope], confidence: null });
  }
  return null;
}

async function handleAiError(ctx, e) {
  if (!(e instanceof AiError)) throw e;
  if (e.usage) ctx.addUsage(e.usage);
  if (e.kind === 'CONTENT_FILTERED') {
    ctx.guardrails.outcome = 'content_filtered';
    return finalize(ctx, { type: 'refusal', answer: 'I can\'t help with that request because it was flagged by our content safety filter. Please rephrase your banking question.', errorCode: 'CONTENT_FILTERED' });
  }
  ctx.guardrails.outcome = 'error';
  const map = { RATE_LIMITED: [429, 'AI_RATE_LIMITED'], TIMEOUT: [504, 'AI_TIMEOUT'], NOT_CONFIGURED: [503, 'AI_NOT_CONFIGURED'], UPSTREAM: [502, 'AI_UPSTREAM_ERROR'], BAD_REQUEST: [502, 'AI_UPSTREAM_ERROR'] };
  const [status, code] = map[e.kind] || [502, 'AI_UPSTREAM_ERROR'];
  const friendly = {
    RATE_LIMITED: 'The assistant is handling a lot of requests right now. Please try again in a few seconds.',
    TIMEOUT: 'The assistant took too long to respond. Please try again.',
    NOT_CONFIGURED: 'The AI assistant is not configured yet. An administrator needs to add the Azure OpenAI settings.',
  }[e.kind] || 'The assistant is temporarily unavailable. Please try again shortly.';
  return finalize(ctx, { type: 'error', answer: friendly, httpStatus: status, errorCode: code });
}

// ---------------- RAG: policy & product Q&A ----------------
async function ragAnswer(ctx, question, o = {}) {
  const topK = Number(o.topK || config.rag.topK);
  const threshold = Number(o.threshold ?? config.rag.similarityThreshold);
  const collection = o.collection || config.qdrant.collection;
  const version = String(o.promptVersion || config.prompts.ragVersion);
  Object.assign(ctx.params, { topK, threshold, collection });

  if (o.useRag === false) return modelOnly(ctx, question, o);

  const { vectors, usage } = await embed([question], { purpose: 'query' });
  ctx.addUsage(usage);
  const hits = await vs.search(collection, vectors[0], topK);
  ctx.debug.retrieved = hits.map((h) => ({ document: h.document_name, blobName: h.blob_name, page: h.page, chunkId: h.chunk_id, score: Number(h.score.toFixed(4)), passed: h.score >= threshold, text: h.text }));
  const passing = hits.filter((h) => h.score >= threshold);
  logger.info('retrieval', { topK, threshold, hits: hits.length, passing: passing.length, topScore: hits[0]?.score });

  if (!passing.length) {
    // Nothing relevant: do NOT call the chat model to guess.
    ctx.guardrails.outcome = 'not_found';
    return finalize(ctx, { type: 'not_found', answer: NOT_FOUND, confidence: 'low' });
  }

  // Fit retrieved chunks into the context budget.
  const used = [];
  let budget = config.rag.maxContextTokens;
  for (const h of passing) {
    const n = h.token_count || tokens.count(h.text);
    if (n > budget) break;
    budget -= n; used.push(h);
  }
  const labelled = used.map((h, i) => ({ label: `S${i + 1}`, hit: h }));
  const context = labelled.map(({ label, hit }) => `[${label}] Document: ${hit.document_name} | Page: ${hit.page}\n${hit.text}`).join('\n\n---\n\n');

  const template = prompts.load('rag-answer', version);
  ctx.promptVersion = template.ref;
  const temperature = Number(o.temperature ?? template.temperature ?? config.generation.temperature);
  const topP = Number(o.topP ?? template.top_p ?? config.generation.topP);
  const maxTokens = Number(o.maxTokens ?? template.max_tokens ?? config.generation.maxOutputTokens);
  const reasoningEffort = o.reasoningEffort || config.azure.reasoningEffort || undefined;
  Object.assign(ctx.params, { temperature, topP, maxTokens, reasoningEffort, samplingSent: process.env.AZURE_OPENAI_OMIT_SAMPLING !== 'true' });
  const messages = prompts.build(template, { context, question, canary: CANARY, bank: 'Kestrel Bank' });
  ctx.debug.estimatedPromptTokens = tokens.countMessages(messages);

  const wantsJson = template.response_format === 'json';
  let r = await chat({ messages, temperature, topP, maxTokens, json: wantsJson, purpose: 'rag-answer', reasoningEffort });
  ctx.addUsage(r.usage); ctx.model = r.model;
  let parsed = ragSchema.safeParse(parseJson(r.message.content));
  ctx.debug.formatCompliant = parsed.success;
  if (!parsed.success && wantsJson) {
    // One corrective retry for invalid structured output.
    logger.warn('invalid JSON from model; retrying once');
    r = await chat({ messages: [...messages, { role: 'assistant', content: r.message.content || '' }, { role: 'user', content: 'Your previous reply was not valid JSON matching the required schema. Reply again with ONLY the JSON object.' }], temperature: 0, topP, maxTokens, json: true, purpose: 'rag-answer-retry' });
    ctx.addUsage(r.usage);
    parsed = ragSchema.safeParse(parseJson(r.message.content));
  }
  ctx.debug.rawOutput = r.message.content;
  let data;
  if (parsed.success) data = parsed.data;
  else {
    // Non-JSON output (e.g. plain baseline prompt): accept text, recover [S#] citations from it.
    const raw = String(r.message.content || '').trim();
    data = { answer: raw, sources: [...new Set(raw.match(/S\d+/g) || [])], confidence: 'medium' };
  }

  // Grounding: only citations that point at retrieved chunks count; no valid source => no answer.
  const byLabel = new Map(labelled.map((x) => [x.label, x.hit]));
  const cited = [...new Set(data.sources.map((s) => String(s).replace(/[[\]\s]/g, '').toUpperCase()))];
  const valid = cited.filter((s) => byLabel.has(s));
  if (cited.length !== valid.length) ctx.guardrails.invalidCitations = cited.filter((s) => !byLabel.has(s));
  ctx.sources = valid.map((s) => {
    const h = byLabel.get(s);
    return { label: s, document: h.document_name, page: h.page, chunkId: h.chunk_id, blobPath: h.blob_path, score: Number(h.score.toFixed(4)), snippet: h.text.slice(0, 280) };
  });

  if (data.answerable === false || !valid.length) {
    ctx.guardrails.outcome = 'not_found';
    if (data.answerable !== false) ctx.guardrails.groundingFailed = true;
    ctx.sources = [];
    return finalize(ctx, { type: 'not_found', answer: NOT_FOUND, confidence: 'low' });
  }

  const out = g.checkOutput(data.answer, CANARY);
  if (!out.ok) {
    ctx.guardrails.outcome = 'blocked_output'; ctx.guardrails.output = out.issues; ctx.sources = [];
    logger.warn('output guardrail blocked answer', { issues: out.issues });
    return finalize(ctx, { type: 'blocked', answer: 'I can\'t share that response. Please ask a question about our banking products or policies.' });
  }
  if (out.issues.length) ctx.guardrails.output = out.issues;

  // Confidence = model self-assessment, capped by retrieval strength.
  const best = Math.max(...ctx.sources.map((s) => s.score));
  let confidence = data.confidence;
  if (best < threshold + 0.05 && confidence === 'high') confidence = 'medium';
  if (confidence === 'low' && !o.noEscalation) {
    ctx.guardrails.lowConfidence = true;
    return escalateFinal(ctx, 'low_confidence', `\n\nWhat I found so far (please treat with caution): ${out.masked}`);
  }
  return finalize(ctx, { type: 'rag', answer: out.masked, confidence });
}

// Model-only baseline (experiment E5 only — never used for customers).
async function modelOnly(ctx, question, o) {
  const template = prompts.load('model-only', 1);
  ctx.promptVersion = template.ref;
  const temperature = Number(o.temperature ?? template.temperature);
  const r = await chat({ messages: prompts.build(template, { question, bank: 'Kestrel Bank' }), temperature, topP: Number(o.topP ?? template.top_p), maxTokens: Number(o.maxTokens ?? template.max_tokens), purpose: 'model-only' });
  ctx.addUsage(r.usage); ctx.model = r.model;
  ctx.debug.rawOutput = r.message.content;
  return finalize(ctx, { type: 'rag', answer: r.message.content || '', confidence: null });
}

// ---------------- function calling: explain the customer's own transactions ----------------
const TOOLS = [{
  type: 'function',
  function: {
    name: 'get_recent_transactions',
    description: 'Fetch the most recent transactions for one of the authenticated customer\'s own accounts.',
    parameters: {
      type: 'object',
      properties: {
        account_id: { type: 'string', description: 'The id of one of the customer\'s accounts (from the list in the system message).' },
        limit: { type: 'integer', minimum: 1, maximum: 10, description: 'How many recent transactions to fetch (default 3).' },
      },
      required: ['account_id'],
      additionalProperties: false,
    },
  },
}];

const last4 = (n) => (n ? `••${String(n).slice(-4)}` : null);

async function executeTool(ctx, call, accounts) {
  let args = {};
  try { args = JSON.parse(call.function.arguments || '{}'); } catch { /* invalid args handled below */ }
  const record = { id: call.id, name: call.function.name, arguments: { account_id: args.account_id, limit: args.limit ?? 3 } };
  if (call.function.name !== 'get_recent_transactions') {
    ctx.toolCalls.push({ ...record, status: 'denied', reason: 'unknown_tool' });
    return { error: 'UNKNOWN_TOOL' };
  }
  // Ownership check: the model only ever chooses among the caller's accounts; anything else is denied.
  const account = accounts.find((a) => a.id === args.account_id);
  if (!account) {
    ctx.toolCalls.push({ ...record, status: 'denied', reason: 'account_not_owned' });
    ctx.guardrails.toolAccessDenied = true;
    logger.warn('tool call denied: account not owned by caller', { requested: String(args.account_id).slice(0, 40) });
    return { error: 'ACCESS_DENIED: this account does not belong to the authenticated customer.' };
  }
  const limit = Math.min(Math.max(Number(args.limit) || 3, 1), 10);
  // Executed with the CALLER's identity; transaction-service re-checks ownership (defence in depth).
  const data = await callService(`${config.services.transaction}/transactions/accounts/${account.id}/recent?limit=${limit}`, { user: ctx.user, timeoutMs: 5000 });
  ctx.toolCalls.push({ ...record, arguments: { account_id: account.id, limit }, status: 'executed', resultCount: data.entries.length });
  ctx.sources = [{ document: `Account ${last4(account.accountNumber)} — recent transactions`, page: null, chunkId: `tool:get_recent_transactions:${account.id}`, type: 'tool' }];
  return {
    account: { type: account.type, number: last4(account.accountNumber), current_balance: account.balance, currency: 'INR' },
    transactions: data.entries.map((e) => ({
      date: e.createdAt, type: e.type, direction: e.direction, amount: e.amount, balance_after: e.balanceAfter,
      description: g.maskPII(e.description || '').masked, counterparty_account: last4(e.counterpartyAccountNumber), reference: e.reference,
    })),
  };
}

async function explainTransactions(ctx, { message, accountId, count = 3, forceTool = true, overrides = {} }) {
  const accounts = await callService(`${config.services.account}/accounts`, { user: ctx.user, timeoutMs: 5000 });
  if (!accounts.length) {
    ctx.guardrails.outcome = 'allowed';
    return finalize(ctx, { type: 'transactions', answer: 'You don\'t have any accounts yet, so there are no transactions to explain. Open an account from the **Accounts** page to get started.', confidence: 'high' });
  }
  if (accountId && !accounts.some((a) => a.id === accountId)) {
    ctx.guardrails.outcome = 'refused_other_customer_data'; ctx.guardrails.scope = 'other_customer_data';
    return finalize(ctx, { type: 'refusal', answer: g.REFUSALS.other_customer_data });
  }
  const preferred = accountId || accounts[0].id;
  const template = prompts.load('transaction-explainer', overrides.explainVersion || config.prompts.explainVersion);
  ctx.promptVersion = template.ref;
  const temperature = Number(overrides.temperature ?? template.temperature ?? config.generation.explainTemperature);
  const topP = Number(overrides.topP ?? template.top_p ?? config.generation.topP);
  const maxTokens = Number(overrides.maxTokens ?? template.max_tokens ?? config.generation.maxOutputTokens);
  Object.assign(ctx.params, { temperature, topP, maxTokens, count });
  const accountList = accounts.map((a) => `- account_id: ${a.id} | ${a.type} ${last4(a.accountNumber)}${a.nickname ? ` "${a.nickname}"` : ''}${a.id === preferred ? ' (selected)' : ''}`).join('\n');
  const request = message || `Explain my last ${count} transactions in plain language.`;
  const messages = prompts.build(template, { accounts: accountList, selected_account_id: preferred, count, today: new Date().toISOString().slice(0, 10), question: request, canary: CANARY, bank: 'Kestrel Bank' });

  let final = null;
  for (let round = 0; round < 3 && !final; round++) {
    const toolChoice = forceTool && round === 0 ? { type: 'function', function: { name: 'get_recent_transactions' } } : 'auto';
    const r = await chat({ messages, temperature, topP, maxTokens, tools: TOOLS, toolChoice, json: round > 0 || !forceTool, purpose: `explain-round-${round}` });
    ctx.addUsage(r.usage); ctx.model = r.model;
    const calls = r.message.tool_calls || [];
    if (!calls.length) { final = r.message.content; break; }
    messages.push({ role: 'assistant', content: r.message.content || null, tool_calls: calls });
    for (const call of calls) {
      const result = await executeTool(ctx, call, accounts);
      messages.push({ role: 'tool', tool_call_id: call.id, content: JSON.stringify(result) });
    }
  }
  if (final === null) throw new AiError('UPSTREAM', 'The model did not produce an answer after tool calls');

  const parsed = explainSchema.safeParse(parseJson(final));
  const data = parsed.success ? parsed.data : { answer: String(final).trim(), confidence: 'medium' };
  ctx.debug.formatCompliant = parsed.success;
  let answer = data.answer;
  if (data.highlights?.length) answer += `\n\n${data.highlights.map((h) => `- ${h}`).join('\n')}`;
  const out = g.checkOutput(answer, CANARY);
  if (!out.ok) {
    ctx.guardrails.outcome = 'blocked_output'; ctx.guardrails.output = out.issues;
    return finalize(ctx, { type: 'blocked', answer: 'I can\'t share that response.' });
  }
  if (!ctx.toolCalls.some((t) => t.status === 'executed')) {
    // Never let the model describe transactions it did not fetch through the tool.
    ctx.guardrails.outcome = 'not_found'; ctx.guardrails.groundingFailed = true;
    return finalize(ctx, { type: 'not_found', answer: 'I couldn\'t retrieve your transactions just now, so I won\'t guess. Please try again or view your statement on the **Statements** page.', confidence: 'low' });
  }
  ctx.guardrails.outcome = 'allowed';
  return finalize(ctx, { type: 'transactions', answer: out.masked, confidence: data.confidence });
}

module.exports = { createContext, inputGuards, ragAnswer, explainTransactions, handleAiError, finalize, CANARY, NOT_FOUND };
