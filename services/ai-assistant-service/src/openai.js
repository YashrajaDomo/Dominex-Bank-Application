'use strict';
// Thin Azure OpenAI REST client (chat completions + embeddings) with retry/back-off,
// timeout, content-filter handling and token-usage logging. No other LLM provider is used.
const { config } = require('./config');
const { logger } = require('./common');

class AiError extends Error {
  constructor(kind, message, extra = {}) {
    super(message);
    this.kind = kind; // RATE_LIMITED | TIMEOUT | CONTENT_FILTERED | NOT_CONFIGURED | UPSTREAM | BAD_REQUEST
    Object.assign(this, extra);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Model capabilities discovered at runtime (some newer models reject max_tokens / temperature).
const adapt = { useMaxCompletionTokens: process.env.AZURE_OPENAI_USE_MAX_COMPLETION_TOKENS === 'true', omitSampling: process.env.AZURE_OPENAI_OMIT_SAMPLING === 'true' };

function url(kind, deployment) {
  const { endpoint, apiVersion } = config.azure;
  if (apiVersion === 'v1') return `${endpoint}/openai/v1/${kind}`;
  return `${endpoint}/openai/deployments/${encodeURIComponent(deployment)}/${kind}?api-version=${encodeURIComponent(apiVersion)}`;
}

function backoffMs(attempt, res) {
  const ms = Number(res?.headers.get('retry-after-ms'));
  if (ms > 0) return Math.min(ms, 20000);
  const s = Number(res?.headers.get('retry-after'));
  if (s > 0) return Math.min(s * 1000, 20000);
  return Math.min(1000 * 2 ** (attempt - 1), 8000) + Math.floor(Math.random() * 250);
}

function isContentFilter(status, body) {
  const e = body?.error || {};
  return status === 400 && (e.code === 'content_filter' || e.innererror?.code === 'ResponsibleAIPolicyViolation');
}

async function post(kind, deployment, payload, { fetchImpl = fetch, maxRetries = config.azure.maxRetries, timeoutMs = config.azure.timeoutMs } = {}) {
  if (!config.azure.configured) throw new AiError('NOT_CONFIGURED', 'Azure OpenAI is not configured');
  const body = config.azure.apiVersion === 'v1' ? { ...payload, model: deployment } : payload;
  for (let attempt = 1; ; attempt++) {
    const started = Date.now();
    let res;
    try {
      res = await fetchImpl(url(kind, deployment), {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'api-key': config.azure.apiKey },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (e) {
      const timeout = e.name === 'TimeoutError' || e.name === 'AbortError';
      logger.warn('azure openai call failed', { kind, attempt, reason: timeout ? 'timeout' : e.message });
      if (attempt > maxRetries) throw new AiError(timeout ? 'TIMEOUT' : 'UPSTREAM', timeout ? 'The AI service timed out' : 'The AI service is unreachable');
      await sleep(backoffMs(attempt));
      continue;
    }
    const text = await res.text();
    let data; try { data = JSON.parse(text); } catch { data = { raw: text }; }
    if (res.ok) return { data, latencyMs: Date.now() - started, attempts: attempt };

    if (isContentFilter(res.status, data)) {
      logger.warn('azure content filter triggered on prompt', { kind });
      throw new AiError('CONTENT_FILTERED', 'The request was blocked by the Azure OpenAI content filter', { filter: data.error?.innererror?.content_filter_result });
    }
    const msg = data?.error?.message || `HTTP ${res.status}`;
    if (res.status === 400 && kind === 'chat/completions') {
      // Auto-adapt for reasoning-style models.
      if (/max_tokens/.test(msg) && /max_completion_tokens/.test(msg) && !adapt.useMaxCompletionTokens) {
        adapt.useMaxCompletionTokens = true;
        body.max_completion_tokens = body.max_tokens; delete body.max_tokens;
        logger.warn('deployment requires max_completion_tokens; adapting');
        continue;
      }
      if (/(temperature|top_p)/.test(msg) && /(unsupported|not supported|does not support)/i.test(msg) && !adapt.omitSampling) {
        adapt.omitSampling = true;
        delete body.temperature; delete body.top_p;
        logger.warn('deployment does not support temperature/top_p; using model defaults');
        continue;
      }
    }
    const retryable = res.status === 429 || res.status >= 500;
    logger.warn('azure openai error response', { kind, status: res.status, attempt, retryable, error: msg.slice(0, 200) });
    if (!retryable || attempt > maxRetries) {
      if (res.status === 429) throw new AiError('RATE_LIMITED', 'The AI service is busy (rate limited). Please try again shortly.', { status: 429 });
      if (res.status === 401 || res.status === 403) throw new AiError('UPSTREAM', 'Azure OpenAI rejected the credentials', { status: res.status });
      if (res.status === 404) throw new AiError('UPSTREAM', 'Azure OpenAI deployment not found — check the deployment name and API version', { status: 404 });
      throw new AiError(res.status < 500 ? 'BAD_REQUEST' : 'UPSTREAM', `Azure OpenAI error: ${msg}`, { status: res.status });
    }
    await sleep(backoffMs(attempt, res));
  }
}

function costUsd({ promptTokens = 0, completionTokens = 0, embeddingTokens = 0 }) {
  const p = config.pricing;
  return (promptTokens * p.inputPer1M + completionTokens * p.outputPer1M + embeddingTokens * p.embeddingPer1M) / 1e6;
}

/**
 * Chat completion. Returns { message, finishReason, usage:{promptTokens,completionTokens,totalTokens}, latencyMs, model }.
 */
async function chat({ messages, temperature, topP, maxTokens, tools, toolChoice, json = false, purpose = 'chat', reasoningEffort }, opts) {
  const payload = { messages };
  if (!adapt.omitSampling) {
    if (temperature !== undefined) payload.temperature = temperature;
    if (topP !== undefined) payload.top_p = topP;
  }
  if (maxTokens) {
    // Reasoning models spend hidden tokens before answering: keep the budget above a floor so the answer is not cut off.
    const budget = adapt.useMaxCompletionTokens ? Math.max(maxTokens, config.azure.minCompletionTokens) : maxTokens;
    payload[adapt.useMaxCompletionTokens ? 'max_completion_tokens' : 'max_tokens'] = budget;
  }
  const effort = reasoningEffort || config.azure.reasoningEffort;
  if (effort) payload.reasoning_effort = effort;
  if (tools?.length) { payload.tools = tools; payload.tool_choice = toolChoice || 'auto'; }
  if (json) payload.response_format = { type: 'json_object' };

  const { data, latencyMs, attempts } = await post('chat/completions', config.azure.chatDeployment, payload, opts);
  const choice = data.choices?.[0] || {};
  const usage = {
    promptTokens: data.usage?.prompt_tokens || 0,
    completionTokens: data.usage?.completion_tokens || 0,
    totalTokens: data.usage?.total_tokens || 0,
    reasoningTokens: data.usage?.completion_tokens_details?.reasoning_tokens || 0,
  };
  // LLM fundamentals: token usage of EVERY call is logged, read from the API response usage field.
  logger.info('llm call', {
    purpose, deployment: config.azure.chatDeployment, model: data.model, ...usage, latencyMs, attempts,
    finishReason: choice.finish_reason, reasoningEffort: payload.reasoning_effort, temperature: payload.temperature, topP: payload.top_p, maxTokens,
    estimatedCostUsd: Number(costUsd(usage).toFixed(6)),
  });
  if (choice.finish_reason === 'length' && !choice.message?.content && !choice.message?.tool_calls) {
    logger.warn('completion budget exhausted by reasoning tokens; raise AZURE_OPENAI_MIN_COMPLETION_TOKENS or lower AZURE_OPENAI_REASONING_EFFORT', usage);
  }
  if (choice.finish_reason === 'content_filter') {
    throw new AiError('CONTENT_FILTERED', 'The response was withheld by the Azure OpenAI content filter', { usage, filter: choice.content_filter_results });
  }
  return { message: choice.message || {}, finishReason: choice.finish_reason, usage, latencyMs, model: data.model || config.azure.chatDeployment };
}

/** Embeddings for an array of strings. Returns { vectors, usage:{embeddingTokens} }. */
async function embed(inputs, { purpose = 'embedding' } = {}, opts) {
  const { data, latencyMs } = await post('embeddings', config.azure.embeddingDeployment, { input: inputs }, opts);
  const vectors = data.data.sort((a, b) => a.index - b.index).map((d) => d.embedding);
  const embeddingTokens = data.usage?.prompt_tokens || data.usage?.total_tokens || 0;
  logger.info('embedding call', { purpose, deployment: config.azure.embeddingDeployment, inputs: inputs.length, embeddingTokens, latencyMs });
  return { vectors, usage: { embeddingTokens } };
}

module.exports = { chat, embed, costUsd, AiError, _internal: { post, backoffMs, adapt } };
