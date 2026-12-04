'use strict';
// Token counting with the same BPE family the GPT-4o / GPT-4.1 / text-embedding-3 models use.
const { getEncoding } = require('js-tiktoken');

const enc = getEncoding(process.env.TOKEN_ENCODING || 'o200k_base');

const count = (text) => enc.encode(String(text ?? '')).length;
const encode = (text) => enc.encode(String(text ?? ''));
const decode = (tokens) => enc.decode(tokens);

/** Approximate chat-format token count (≈3 tokens framing per message + 3 for the reply primer). */
function countMessages(messages) {
  let n = 3;
  for (const m of messages) n += 3 + count(typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '')) + (m.tool_calls ? count(JSON.stringify(m.tool_calls)) : 0);
  return n;
}

module.exports = { count, encode, decode, countMessages };
