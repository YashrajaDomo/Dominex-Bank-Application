'use strict';
// ai-assistant-service's own relational store: audit log, escalations, ingestion registry.
const { createDb, randomUUID } = require('./common');

const db = createDb();
const MIGRATION = `
CREATE TABLE IF NOT EXISTS ai_audit_log (
  id UUID PRIMARY KEY,
  ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id UUID,
  user_role TEXT,
  correlation_id TEXT,
  endpoint TEXT NOT NULL,
  prompt_version TEXT,
  model_deployment TEXT,
  embedding_deployment TEXT,
  prompt_tokens INT NOT NULL DEFAULT 0,
  completion_tokens INT NOT NULL DEFAULT 0,
  total_tokens INT NOT NULL DEFAULT 0,
  embedding_tokens INT NOT NULL DEFAULT 0,
  estimated_cost_usd NUMERIC(12,8) NOT NULL DEFAULT 0,
  retrieved_sources JSONB NOT NULL DEFAULT '[]',
  guardrail_outcome TEXT NOT NULL,
  guardrail_details JSONB NOT NULL DEFAULT '{}',
  masked_input TEXT,
  answer_preview TEXT,
  response_type TEXT,
  confidence TEXT,
  escalated BOOLEAN NOT NULL DEFAULT false,
  tool_calls JSONB NOT NULL DEFAULT '[]',
  params JSONB NOT NULL DEFAULT '{}',
  latency_ms INT,
  error_code TEXT
);
CREATE INDEX IF NOT EXISTS ai_audit_ts_idx ON ai_audit_log(ts DESC);
CREATE TABLE IF NOT EXISTS escalations (
  id UUID PRIMARY KEY,
  ticket TEXT NOT NULL UNIQUE,
  ts TIMESTAMPTZ NOT NULL DEFAULT now(),
  user_id UUID,
  correlation_id TEXT,
  reason TEXT NOT NULL,
  masked_question TEXT,
  status TEXT NOT NULL DEFAULT 'OPEN'
);
CREATE TABLE IF NOT EXISTS ingested_documents (
  collection TEXT NOT NULL,
  blob_name TEXT NOT NULL,
  etag TEXT,
  content_hash TEXT NOT NULL,
  chunk_count INT NOT NULL,
  chunk_size INT NOT NULL,
  chunk_overlap INT NOT NULL,
  pages INT,
  embedding_tokens INT,
  last_modified TIMESTAMPTZ,
  ingested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (collection, blob_name)
);
CREATE TABLE IF NOT EXISTS ingestion_runs (
  id UUID PRIMARY KEY,
  started_at TIMESTAMPTZ NOT NULL,
  finished_at TIMESTAMPTZ,
  triggered_by UUID,
  collection TEXT,
  summary JSONB
);`;

async function audit(entry) {
  await db.query(
    `INSERT INTO ai_audit_log (id,user_id,user_role,correlation_id,endpoint,prompt_version,model_deployment,embedding_deployment,
       prompt_tokens,completion_tokens,total_tokens,embedding_tokens,estimated_cost_usd,retrieved_sources,guardrail_outcome,
       guardrail_details,masked_input,answer_preview,response_type,confidence,escalated,tool_calls,params,latency_ms,error_code)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25)`,
    [randomUUID(), entry.userId, entry.userRole, entry.correlationId, entry.endpoint, entry.promptVersion, entry.model, entry.embeddingModel,
      entry.usage?.promptTokens || 0, entry.usage?.completionTokens || 0, entry.usage?.totalTokens || 0, entry.usage?.embeddingTokens || 0,
      entry.usage?.estimatedCostUsd || 0, JSON.stringify(entry.sources || []), entry.outcome, JSON.stringify(entry.guardrails || {}),
      entry.maskedInput, entry.answerPreview, entry.type, entry.confidence, !!entry.escalated, JSON.stringify(entry.toolCalls || []),
      JSON.stringify(entry.params || {}), entry.latencyMs, entry.errorCode || null]);
}

async function escalate({ userId, correlationId, reason, maskedQuestion }) {
  const ticket = `ESC-${Date.now().toString(36).toUpperCase().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`;
  await db.query('INSERT INTO escalations (id,ticket,user_id,correlation_id,reason,masked_question) VALUES ($1,$2,$3,$4,$5,$6)',
    [randomUUID(), ticket, userId, correlationId, reason, maskedQuestion]);
  return ticket;
}

module.exports = { db, MIGRATION, audit, escalate };
