'use strict';
process.env.PROMPTS_DIR = require('node:path').join(__dirname, '..', '..', '..', 'prompts');
const test = require('node:test');
const assert = require('node:assert/strict');
const { chunkDocument } = require('../src/chunker');
const tokens = require('../src/tokens');
const prompts = require('../src/prompts');
const { pointId } = require('../src/ingest');

const para = (i) => `Section ${i}. The monthly average balance for metro branches is ₹7,500 and a shortfall charge of 6% applies. `.repeat(6);

test('chunks respect the token size, carry overlap and never span pages', () => {
  const pages = [{ page: 1, text: [1, 2, 3, 4, 5, 6].map(para).join('\n\n') }, { page: 2, text: para(7) }];
  const chunks = chunkDocument(pages, { size: 200, overlap: 40 });
  assert.ok(chunks.length > 3);
  for (const c of chunks) assert.ok(c.tokenCount <= 230, `chunk too large: ${c.tokenCount}`);
  assert.ok(chunks.some((c) => c.page === 2));
  // overlap: the start of chunk n+1 repeats the end of chunk n (same page)
  const a = chunks[0].text; const b = chunks[1].text;
  assert.ok(b.startsWith(a.slice(-60).trim().split('. ').pop().slice(0, 20)) || a.includes(b.slice(0, 40)));
  assert.deepEqual(chunks.map((c) => c.chunkIndex), chunks.map((_, i) => i));
});

test('overlap must be smaller than size', () => {
  assert.throws(() => chunkDocument([{ page: 1, text: 'x' }], { size: 100, overlap: 100 }));
});

test('token counting works', () => {
  assert.ok(tokens.count('What is the minimum balance for a savings account?') > 5);
});

test('point ids are deterministic (re-ingestion overwrites instead of duplicating)', () => {
  assert.equal(pointId('c', 'a.pdf', 3), pointId('c', 'a.pdf', 3));
  assert.notEqual(pointId('c', 'a.pdf', 3), pointId('c', 'a.pdf', 4));
  assert.match(pointId('c', 'a.pdf', 3), /^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-a[0-9a-f]{3}-[0-9a-f]{12}$/);
});

test('all prompt templates parse; v3 has few-shot examples and the grounding rule', () => {
  const list = prompts.list();
  assert.ok(list.find((p) => p.ref === 'rag-answer@3'));
  const v3 = prompts.load('rag-answer', 3);
  assert.ok(v3.examples.length >= 4);
  assert.match(v3.system, /Answer ONLY from the provided context/);
  const msgs = prompts.build(v3, { context: 'CTX', question: 'Q?', canary: 'K-1', bank: 'Dominex Bank' });
  assert.equal(msgs[0].role, 'system');
  assert.match(msgs[0].content, /K-1/);
  assert.equal(msgs.at(-1).content.includes('Q?'), true);
  assert.equal(prompts.load('transaction-explainer', 1).response_format, 'json');
});
