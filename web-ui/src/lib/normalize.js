// The contract does not pin down the shapes of the admin AI endpoints
// (ingest, ingest/status, metrics, audit, escalations). These helpers accept
// the most likely field names so the UI degrades gracefully.

const first = (...vals) => vals.find((v) => v !== undefined && v !== null);
const asArray = (v, ...keys) => {
  if (Array.isArray(v)) return v;
  for (const k of keys) if (Array.isArray(v?.[k])) return v[k];
  return [];
};

/** Object map {k: n} or array [{key, count}] → [{key, value}] */
function toPairs(v, keyNames = ['outcome', 'name', 'key', 'label'], valNames = ['count', 'value', 'requests', 'total']) {
  if (!v) return [];
  if (Array.isArray(v))
    return v.map((x) => ({ key: first(...keyNames.map((k) => x[k])) ?? '?', value: Number(first(...valNames.map((k) => x[k]))) || 0 }));
  if (typeof v === 'object') return Object.entries(v).map(([key, value]) => ({ key, value: Number(typeof value === 'object' ? first(value?.count, value?.value) : value) || 0 }));
  return [];
}

export function normalizeIngestResult(res) {
  const docs = asArray(res, 'documents', 'results', 'files', 'items').map((d) => ({
    name: first(d.document, d.name, d.file, d.blobName, d.source) || 'Unknown',
    status: String(first(d.status, d.result, d.action) || 'unknown').toLowerCase(),
    chunks: first(d.chunks, d.chunkCount, d.chunksIndexed, d.chunk_count, d.points),
    error: first(d.error, d.message, d.reason),
  }));
  const counts = docs.reduce((acc, d) => ({ ...acc, [d.status]: (acc[d.status] || 0) + 1 }), {});
  const t = res?.totals || res?.summary || {};
  const totals = {
    documents: first(t.documents, t.total, docs.length),
    indexed: first(t.indexed, counts.indexed, 0),
    updated: first(t.updated, counts.updated, 0),
    unchanged: first(t.unchanged, t.skipped, counts.unchanged, 0),
    removed: first(t.removed, t.deleted, counts.removed, 0),
    failed: first(t.failed, t.errors, counts.failed, 0),
    chunks: first(t.chunksInCollection, t.chunks, t.totalChunks, res?.totalChunks, docs.reduce((s, d) => s + (Number(d.chunks) || 0), 0)),
  };
  return { docs, totals, durationMs: first(res?.durationMs, res?.latencyMs, res?.elapsedMs), collection: first(res?.collection, res?.collectionName) };
}

export function normalizeIngestStatus(s) {
  const rawDocs = first(s?.documents, s?.perDocument, s?.byDocument, s?.docs);
  let docs = [];
  if (Array.isArray(rawDocs))
    docs = rawDocs.map((d) => ({
      name: first(d.document, d.name, d.file, d.source) || 'Unknown',
      chunks: first(d.chunks, d.chunkCount, d.count, d.points),
      updatedAt: first(d.lastIngestedAt, d.ingestedAt, d.updatedAt, d.lastModified),
    }));
  else if (rawDocs && typeof rawDocs === 'object')
    docs = Object.entries(rawDocs).map(([name, v]) => ({ name, chunks: typeof v === 'object' ? first(v.chunks, v.count) : v }));
  const lastRun = first(s?.lastRun, s?.lastIngestion, s?.lastIngestedAt, s?.lastRunAt, s?.updatedAt);
  return {
    collection: first(s?.collection, s?.collectionName, s?.name) || '—',
    points: first(s?.totalPoints, s?.pointsCount, s?.points_count, s?.points, s?.totalVectors, s?.vectorsCount, s?.vectors, s?.vectors_count, s?.count),
    status: first(s?.status, s?.state),
    lastRun: typeof lastRun === 'object' && lastRun ? first(lastRun.finishedAt, lastRun.completedAt, lastRun.at, lastRun.timestamp, lastRun.startedAt) : lastRun,
    lastRunInfo: typeof lastRun === 'object' ? lastRun : null,
    docs,
    raw: s,
  };
}

export function normalizeMetrics(m) {
  const requests = Number(first(m?.requests, m?.totalRequests, m?.requestCount, m?.count)) || 0;
  const tokens = m?.tokens || m?.usage || {};
  const totalTokens = Number(first(m?.totalTokens, tokens.total, tokens.totalTokens)) || 0;
  const promptTokens = first(m?.promptTokens, tokens.prompt, tokens.promptTokens);
  const completionTokens = first(m?.completionTokens, tokens.completion, tokens.completionTokens);
  const totalCost = first(m?.estimatedCostUsd, m?.totalCostUsd, m?.totalEstimatedCostUsd, m?.cost?.totalUsd, m?.costUsd);
  const avg = first(m?.avgTokensPerRequest, m?.averageTokensPerRequest, m?.avgTokens, requests ? totalTokens / requests : 0);
  const per1000 = first(
    m?.costPer1000QuestionsUsd,
    m?.estimatedCostPer1000Questions,
    m?.costPer1000Questions,
    m?.estimatedCostPer1000Requests,
    m?.costPer1000,
    m?.cost?.per1000Questions,
    totalCost != null && requests ? (Number(totalCost) / requests) * 1000 : null
  );
  const outcomes = toPairs(first(m?.byOutcome, m?.outcomes, m?.guardrailOutcomes, m?.byGuardrailOutcome));
  const types = toPairs(first(m?.byType, m?.types), ['type', 'name', 'key']);
  return { requests, totalTokens, promptTokens, completionTokens, totalCost, avg: Number(avg) || 0, per1000, outcomes, types, raw: m };
}

export function normalizeAudit(list) {
  return asArray(list, 'items', 'entries', 'records', 'audit').map((a, i) => ({
    id: first(a.id, a.correlationId, i),
    time: first(a.timestamp, a.createdAt, a.time, a.at),
    user: first(a.userEmail, a.email, a.user?.email, a.userName, a.userId, a.user),
    correlationId: a.correlationId,
    promptVersion: a.promptVersion,
    model: a.model,
    tokens: first(a.usage?.totalTokens, a.totalTokens, a.tokens?.total, typeof a.tokens === 'number' ? a.tokens : undefined),
    sources: Array.isArray(a.sources) ? a.sources : null,
    sourceCount: Array.isArray(a.sources) ? a.sources.length : first(a.sourceCount, a.sourcesCount, a.sources),
    outcome: first(a.outcome, a.guardrails?.outcome, a.guardrailOutcome),
    type: a.type,
    maskedInput: first(a.maskedInput, a.maskedMessage, a.input, a.question),
    latencyMs: a.latencyMs,
    raw: a,
  }));
}

export function normalizeEscalations(list) {
  return asArray(list, 'items', 'escalations', 'queue').map((e, i) => ({
    id: first(e.id, e.correlationId, i),
    ticket: e.ticket,
    time: first(e.createdAt, e.timestamp, e.time),
    user: first(e.ticket, e.userEmail, e.email, e.userName, e.userId, e.user),
    reason: first(e.reason, e.category, e.trigger),
    message: first(e.maskedQuestion, e.maskedMessage, e.maskedInput, e.message, e.question, e.summary),
    status: first(e.status, e.state) || 'OPEN',
    correlationId: e.correlationId,
    raw: e,
  }));
}
