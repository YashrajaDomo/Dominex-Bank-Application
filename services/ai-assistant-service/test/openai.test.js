'use strict';
// Error-handling tests for the Azure OpenAI client: 429 retry with back-off, timeout, content filter, auth errors.
process.env.AZURE_OPENAI_ENDPOINT = 'https://unit-test.services.ai.azure.com/api/projects/demo';
process.env.AZURE_OPENAI_API_KEY = 'test-key';
process.env.AZURE_OPENAI_CHAT_DEPLOYMENT = 'chat';
process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT = 'embed';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeEndpoint } = require('../src/config');
const { _internal: { post }, AiError } = require('../src/openai');

const ok = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } });
const err = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });

test('normalises resource, cognitiveservices and Foundry project endpoints', () => {
  assert.equal(normalizeEndpoint('https://x.openai.azure.com/'), 'https://x.openai.azure.com');
  assert.equal(normalizeEndpoint('https://x.cognitiveservices.azure.com/'), 'https://x.cognitiveservices.azure.com');
  assert.equal(normalizeEndpoint('https://x.services.ai.azure.com/api/projects/bank'), 'https://x.services.ai.azure.com');
});

test('builds the deployment URL with api-version and api-key header', async () => {
  let seen;
  await post('chat/completions', 'chat', { messages: [] }, { fetchImpl: async (url, init) => { seen = { url, init }; return ok({ choices: [] }); } });
  assert.match(seen.url, /^https:\/\/unit-test\.services\.ai\.azure\.com\/openai\/deployments\/chat\/chat\/completions\?api-version=/);
  assert.equal(seen.init.headers['api-key'], 'test-key');
});

test('retries 429 honouring retry-after-ms, then succeeds', async () => {
  let calls = 0;
  const started = Date.now();
  const r = await post('chat/completions', 'chat', {}, { fetchImpl: async () => (++calls < 3 ? err(429, { error: { code: '429', message: 'Rate limit' } }, { 'retry-after-ms': '50' }) : ok({ choices: [{}] })) });
  assert.equal(calls, 3);
  assert.equal(r.attempts, 3);
  assert.ok(Date.now() - started >= 100);
});

test('gives up on persistent 429 with RATE_LIMITED', async () => {
  await assert.rejects(
    post('chat/completions', 'chat', {}, { maxRetries: 1, fetchImpl: async () => err(429, { error: { message: 'busy' } }, { 'retry-after-ms': '10' }) }),
    (e) => e instanceof AiError && e.kind === 'RATE_LIMITED');
});

test('retries 503 then succeeds', async () => {
  let calls = 0;
  await post('embeddings', 'embed', {}, { fetchImpl: async () => (++calls === 1 ? err(503, { error: { message: 'unavailable' } }, { 'retry-after-ms': '10' }) : ok({ data: [] })) });
  assert.equal(calls, 2);
});

test('timeout is retried and finally reported as TIMEOUT', async () => {
  let calls = 0;
  const slow = (_u, init) => new Promise((_res, rej) => { calls++; init.signal.addEventListener('abort', () => rej(Object.assign(new Error('aborted'), { name: 'TimeoutError' }))); });
  await assert.rejects(post('chat/completions', 'chat', {}, { fetchImpl: slow, timeoutMs: 30, maxRetries: 1 }), (e) => e.kind === 'TIMEOUT');
  assert.equal(calls, 2);
});

test('content filter on the prompt is not retried', async () => {
  let calls = 0;
  const body = { error: { code: 'content_filter', message: 'filtered', innererror: { code: 'ResponsibleAIPolicyViolation', content_filter_result: { violence: { filtered: true } } } } };
  await assert.rejects(post('chat/completions', 'chat', {}, { fetchImpl: async () => { calls++; return err(400, body); } }), (e) => e.kind === 'CONTENT_FILTERED');
  assert.equal(calls, 1);
});

test('401 is not retried and reports credential problem', async () => {
  let calls = 0;
  await assert.rejects(post('chat/completions', 'chat', {}, { fetchImpl: async () => { calls++; return err(401, { error: { message: 'bad key' } }); } }), (e) => e.kind === 'UPSTREAM' && /credentials/.test(e.message));
  assert.equal(calls, 1);
});

test('adapts to models that require max_completion_tokens', async () => {
  const bodies = [];
  await post('chat/completions', 'chat', { messages: [], max_tokens: 100 }, { fetchImpl: async (_u, init) => {
    bodies.push(JSON.parse(init.body));
    return bodies.length === 1 ? err(400, { error: { message: "Unsupported parameter: 'max_tokens' is not supported with this model. Use 'max_completion_tokens' instead." } }) : ok({ choices: [] });
  } });
  assert.equal(bodies[1].max_completion_tokens, 100);
  assert.equal(bodies[1].max_tokens, undefined);
});
