'use strict';
// Token-based chunking with overlap. Chunks never span pages, so each one has an exact page citation.
// Splits prefer paragraph/sentence boundaries; a window that is too long is cut on tokens.
const tokens = require('./tokens');

function splitUnits(text) {
  // paragraphs -> sentences, keeping punctuation
  return text.split(/\n{2,}/).flatMap((para) => para.match(/[^.!?\n]+(?:[.!?]+|\n|$)/g) || [para]).map((s) => s.trim()).filter(Boolean);
}

function chunkPage(text, { size, overlap }) {
  const units = splitUnits(text).flatMap((u) => {
    const t = tokens.encode(u);
    if (t.length <= size) return [{ text: u, n: t.length }];
    const parts = []; // a single giant sentence: hard split on tokens
    for (let i = 0; i < t.length; i += size - overlap) parts.push({ text: tokens.decode(t.slice(i, i + size)), n: Math.min(size, t.length - i) });
    return parts;
  });
  const chunks = [];
  let cur = [];
  let curN = 0;
  for (const u of units) {
    if (curN + u.n > size && cur.length) {
      chunks.push(cur.map((x) => x.text).join(' '));
      // carry the last units (up to `overlap` tokens) into the next chunk
      const carry = [];
      let carryN = 0;
      for (let i = cur.length - 1; i >= 0 && carryN + cur[i].n <= overlap; i--) { carry.unshift(cur[i]); carryN += cur[i].n; }
      cur = carry; curN = carryN;
    }
    cur.push(u); curN += u.n;
  }
  if (cur.length) chunks.push(cur.map((x) => x.text).join(' '));
  return chunks;
}

/** pages: [{page, text}] -> [{page, chunkIndex, text, tokenCount}] */
function chunkDocument(pages, { size = 600, overlap = 80 } = {}) {
  if (overlap >= size) throw new Error('Chunk overlap must be smaller than chunk size');
  const out = [];
  for (const p of pages) {
    for (const text of chunkPage(p.text, { size, overlap })) {
      if (text.trim().length < 20) continue;
      out.push({ page: p.page, chunkIndex: out.length, text, tokenCount: tokens.count(text) });
    }
  }
  return out;
}

module.exports = { chunkDocument };
