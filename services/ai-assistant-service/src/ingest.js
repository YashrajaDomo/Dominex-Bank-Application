'use strict';
// Ingestion pipeline: Azure Blob Storage -> extract -> chunk (with overlap) -> embed (Azure OpenAI) -> Qdrant.
// Re-ingestion is incremental: unchanged blobs (same content hash + chunk settings) are skipped, changed blobs
// have their old vectors deleted before new ones are written, and blobs removed from storage are purged.
const crypto = require('node:crypto');
const { BlobServiceClient } = require('@azure/storage-blob');
const { config } = require('./config');
const { logger, randomUUID, AppError } = require('./common');
const { extract } = require('./extract');
const { chunkDocument } = require('./chunker');
const { embed, costUsd } = require('./openai');
const { detectInjection } = require('./guardrails');
const vs = require('./vectorstore');
const { db } = require('./store');

let running = false;

function containerClient() {
  if (!config.blob.configured) throw new AppError(503, 'STORAGE_NOT_CONFIGURED', 'Azure Blob Storage is not configured');
  return BlobServiceClient.fromConnectionString(config.blob.connectionString).getContainerClient(config.blob.container);
}

// Deterministic point id per (collection, blob, chunk) => re-runs overwrite rather than duplicate.
function pointId(collection, blobName, chunkIndex) {
  const h = crypto.createHash('sha1').update(`${collection}|${blobName}|${chunkIndex}`).digest('hex');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

const prettyName = (blobName) => blobName.replace(/\.(pdf|docx|txt|md)$/i, '');

async function streamToBuffer(stream) {
  const parts = [];
  for await (const c of stream) parts.push(Buffer.isBuffer(c) ? c : Buffer.from(c));
  return Buffer.concat(parts);
}

async function ingestAll({ force = false, chunkSizeTokens, chunkOverlapTokens, collection, userId } = {}) {
  if (running) throw new AppError(409, 'INGESTION_RUNNING', 'An ingestion run is already in progress');
  running = true;
  const started = Date.now();
  const size = Number(chunkSizeTokens || config.rag.chunkSizeTokens);
  const overlap = Number(chunkOverlapTokens ?? config.rag.chunkOverlapTokens);
  const coll = collection || config.qdrant.collection;
  const runId = randomUUID();
  const results = [];
  let embeddingTokens = 0;
  try {
    await db.query('INSERT INTO ingestion_runs (id,started_at,triggered_by,collection) VALUES ($1,now(),$2,$3)', [runId, userId || null, coll]);
    const container = containerClient();
    await container.createIfNotExists().catch((e) => { throw new AppError(503, 'STORAGE_UNAVAILABLE', `Azure Blob Storage is unreachable: ${e.message.split(/\r?\n/)[0]}`); });
    const known = new Map((await db.query('SELECT * FROM ingested_documents WHERE collection=$1', [coll])).rows.map((r) => [r.blob_name, r]));
    const seen = new Set();
    let collectionReady = !!(await vs.getCollection(coll));
    if (collectionReady) {
      // Embedding model changed (different vector size)? Old vectors are unusable: rebuild the collection.
      const existing = (await vs.getCollection(coll))?.config?.params?.vectors?.size;
      const probe = await embed(['dimension probe'], { purpose: 'dimension-probe' });
      embeddingTokens += probe.usage.embeddingTokens;
      if (existing && existing !== probe.vectors[0].length) {
        logger.warn('embedding dimension changed; rebuilding collection', { collection: coll, from: existing, to: probe.vectors[0].length });
        await vs.deleteCollection(coll);
        await db.query('DELETE FROM ingested_documents WHERE collection=$1', [coll]);
        known.clear();
        collectionReady = false;
      }
    }
    logger.info('ingestion started', { collection: coll, chunkSize: size, overlap, force });

    for await (const item of container.listBlobsFlat({ includeMetadata: true })) {
      const name = item.name;
      seen.add(name);
      const t0 = Date.now();
      try {
        const buffer = await streamToBuffer((await container.getBlobClient(name).download()).readableStreamBody);
        const hash = crypto.createHash('sha256').update(buffer).digest('hex');
        const prev = known.get(name);
        if (!force && collectionReady && prev && prev.content_hash === hash && prev.chunk_size === size && prev.chunk_overlap === overlap) {
          results.push({ name, status: 'unchanged', chunks: prev.chunk_count });
          logger.info('blob unchanged; skipped', { blob: name });
          continue;
        }
        const pages = await extract(name, buffer);
        const chunks = chunkDocument(pages, { size, overlap });
        if (!chunks.length) throw new Error('No extractable text');
        const vectors = [];
        for (let i = 0; i < chunks.length; i += 16) {
          const r = await embed(chunks.slice(i, i + 16).map((c) => `${prettyName(name)} (page ${c.page})\n${c.text}`), { purpose: 'ingestion' });
          vectors.push(...r.vectors);
          embeddingTokens += r.usage.embeddingTokens;
        }
        if (!collectionReady) { await vs.ensureCollection(coll, vectors[0].length); collectionReady = true; }
        await vs.deleteByBlob(coll, name); // remove the previous version's chunks first: no duplicates
        const uploadDate = item.metadata?.uploadedat || item.properties.lastModified?.toISOString();
        const points = chunks.map((c, i) => {
          const flagged = detectInjection(c.text).injectionDetected; // indirect prompt-injection in documents
          return {
            id: pointId(coll, name, c.chunkIndex),
            vector: vectors[i],
            payload: {
              blob_name: name, document_name: prettyName(name), blob_path: `${config.blob.container}/${name}`, page: c.page,
              chunk_id: `${prettyName(name).toLowerCase().replace(/[^a-z0-9]+/g, '-')}-p${c.page}-c${c.chunkIndex}`,
              chunk_index: c.chunkIndex, upload_date: uploadDate, content_hash: hash, token_count: c.tokenCount,
              chunk_size: size, chunk_overlap: overlap, text: c.text, flagged, ingested_at: new Date().toISOString(),
            },
          };
        });
        for (let i = 0; i < points.length; i += 64) await vs.upsert(coll, points.slice(i, i + 64));
        await db.query(
          `INSERT INTO ingested_documents (collection,blob_name,etag,content_hash,chunk_count,chunk_size,chunk_overlap,pages,embedding_tokens,last_modified,ingested_at)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,now())
           ON CONFLICT (collection,blob_name) DO UPDATE SET etag=$3,content_hash=$4,chunk_count=$5,chunk_size=$6,chunk_overlap=$7,pages=$8,embedding_tokens=$9,last_modified=$10,ingested_at=now()`,
          [coll, name, item.properties.etag, hash, chunks.length, size, overlap, pages.length, null, item.properties.lastModified]);
        const flaggedCount = points.filter((p) => p.payload.flagged).length;
        results.push({ name, status: prev ? 'updated' : 'indexed', chunks: chunks.length, pages: pages.length, flaggedChunks: flaggedCount, durationMs: Date.now() - t0 });
        logger.info('blob ingested', { blob: name, pages: pages.length, chunks: chunks.length, flaggedChunks: flaggedCount, status: prev ? 'updated' : 'indexed' });
      } catch (e) {
        results.push({ name, status: 'failed', chunks: 0, error: e.message });
        logger.error('blob ingestion failed', { blob: name, error: e.message });
      }
    }
    for (const [name] of known) {
      if (seen.has(name)) continue;
      if (collectionReady) await vs.deleteByBlob(coll, name);
      await db.query('DELETE FROM ingested_documents WHERE collection=$1 AND blob_name=$2', [coll, name]);
      results.push({ name, status: 'removed', chunks: 0 });
      logger.info('blob no longer in storage; vectors removed', { blob: name });
    }
    const info = collectionReady ? await vs.getCollection(coll) : null;
    const summary = {
      collection: coll, chunkSizeTokens: size, chunkOverlapTokens: overlap, durationMs: Date.now() - started,
      documents: results,
      totals: {
        documents: results.filter((r) => r.status !== 'removed').length,
        indexed: results.filter((r) => r.status === 'indexed').length,
        updated: results.filter((r) => r.status === 'updated').length,
        unchanged: results.filter((r) => r.status === 'unchanged').length,
        removed: results.filter((r) => r.status === 'removed').length,
        failed: results.filter((r) => r.status === 'failed').length,
        chunksInCollection: info?.points_count ?? 0,
        embeddingTokens, estimatedCostUsd: Number(costUsd({ embeddingTokens }).toFixed(6)),
      },
    };
    await db.query('UPDATE ingestion_runs SET finished_at=now(), summary=$2 WHERE id=$1', [runId, summary]);
    logger.info('ingestion finished', summary.totals);
    return summary;
  } finally {
    running = false;
  }
}

async function status(collection = config.qdrant.collection) {
  const info = await vs.getCollection(collection).catch(() => null);
  const docs = (await db.query('SELECT * FROM ingested_documents WHERE collection=$1 ORDER BY blob_name', [collection])).rows;
  const counts = info ? await vs.countByBlob(collection) : {};
  const last = (await db.query('SELECT * FROM ingestion_runs WHERE collection=$1 AND finished_at IS NOT NULL ORDER BY started_at DESC LIMIT 1', [collection])).rows[0];
  return {
    collection, exists: !!info, pointsCount: info?.points_count ?? 0, vectorSize: info?.config?.params?.vectors?.size ?? null, distance: info?.config?.params?.vectors?.distance ?? null,
    documents: docs.map((d) => ({ name: d.blob_name, chunks: counts[d.blob_name] ?? 0, registeredChunks: d.chunk_count, pages: d.pages, etag: d.etag, contentHash: d.content_hash.slice(0, 12), chunkSize: d.chunk_size, chunkOverlap: d.chunk_overlap, lastModified: d.last_modified, ingestedAt: d.ingested_at })),
    lastRun: last ? { startedAt: last.started_at, finishedAt: last.finished_at, totals: last.summary?.totals } : null,
    running,
  };
}

module.exports = { ingestAll, status, pointId };
