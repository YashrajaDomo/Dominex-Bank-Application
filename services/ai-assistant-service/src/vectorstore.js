'use strict';
// Minimal Qdrant REST client (vector database running locally in a container).
const { config } = require('./config');

async function q(method, path, body) {
  const res = await fetch(`${config.qdrant.url}${path}`, {
    method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(`Qdrant ${method} ${path} failed: ${data?.status?.error || res.status}`);
    err.status = res.status;
    throw err;
  }
  return data.result;
}

async function getCollection(name) {
  try { return await q('GET', `/collections/${name}`); } catch (e) { if (e.status === 404) return null; throw e; }
}

async function ensureCollection(name, dims) {
  const existing = await getCollection(name);
  if (existing) {
    const size = existing.config?.params?.vectors?.size;
    if (size && size !== dims) throw new Error(`Collection ${name} has vector size ${size} but the embedding model returns ${dims}. Use force re-ingest into a new collection.`);
    return existing;
  }
  await q('PUT', `/collections/${name}`, { vectors: { size: dims, distance: 'Cosine' } });
  await q('PUT', `/collections/${name}/index`, { field_name: 'blob_name', field_schema: 'keyword' });
  return getCollection(name);
}

const deleteCollection = (name) => q('DELETE', `/collections/${name}`);
const upsert = (name, points) => q('PUT', `/collections/${name}/points?wait=true`, { points });
const deleteByBlob = (name, blobName) => q('POST', `/collections/${name}/points/delete?wait=true`, { filter: { must: [{ key: 'blob_name', match: { value: blobName } }] } });

async function search(name, vector, limit) {
  let res;
  try {
    res = await q('POST', `/collections/${name}/points/search`, {
    vector, limit, with_payload: true,
    filter: { must_not: [{ key: 'flagged', match: { value: true } }] },
    });
  } catch (e) {
    if (e.status === 404) return []; // nothing ingested yet => behaves as "not found"
    if (/dimension/i.test(e.message)) {
      const { AppError } = require('./common');
      throw new AppError(409, 'INDEX_REBUILD_REQUIRED', 'The knowledge base was built with a different embedding model. An administrator must run ingestion again.');
    }
    throw e;
  }
  return res.map((r) => ({ id: r.id, score: r.score, ...r.payload }));
}

async function countByBlob(name) {
  const out = {};
  let offset = null;
  do {
    const r = await q('POST', `/collections/${name}/points/scroll`, { limit: 256, offset, with_payload: ['blob_name'], with_vector: false });
    for (const p of r.points) out[p.payload.blob_name] = (out[p.payload.blob_name] || 0) + 1;
    offset = r.next_page_offset;
  } while (offset);
  return out;
}

const ping = () => q('GET', '/collections');

module.exports = { deleteCollection, ensureCollection, getCollection, upsert, deleteByBlob, search, countByBlob, ping };
