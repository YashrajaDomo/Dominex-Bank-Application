'use strict';
// gpt-5 family request shape: max_completion_tokens with a floor, reasoning_effort, no temperature/top_p.
process.env.AZURE_OPENAI_ENDPOINT = 'https://unit-test.services.ai.azure.com/api/projects/demo';
process.env.AZURE_OPENAI_API_KEY = 'k';
process.env.AZURE_OPENAI_CHAT_DEPLOYMENT = 'gpt-5-nano';
process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT = 'embed';
process.env.AZURE_OPENAI_USE_MAX_COMPLETION_TOKENS = 'true';
process.env.AZURE_OPENAI_OMIT_SAMPLING = 'true';
process.env.AZURE_OPENAI_REASONING_EFFORT = 'minimal';
process.env.AZURE_OPENAI_MIN_COMPLETION_TOKENS = '2000';
const test = require('node:test');
const assert = require('node:assert/strict');

test('chat payload for gpt-5-nano', async () => {
  let body;
  const realFetch = global.fetch;
  global.fetch = async (_url, init) => {
    body = JSON.parse(init.body);
    return new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: '{}' } }], usage: { prompt_tokens: 10, completion_tokens: 50, total_tokens: 60, completion_tokens_details: { reasoning_tokens: 40 } } }), { status: 200 });
  };
  try {
    const { chat } = require('../src/openai');
    const r = await chat({ messages: [{ role: 'user', content: 'hi' }], temperature: 0.1, topP: 0.9, maxTokens: 500 });
    assert.equal(body.max_completion_tokens, 2000);
    assert.equal(body.max_tokens, undefined);
    assert.equal(body.temperature, undefined);
    assert.equal(body.top_p, undefined);
    assert.equal(body.reasoning_effort, 'minimal');
    assert.equal(r.usage.reasoningTokens, 40);
  } finally { global.fetch = realFetch; }
});
