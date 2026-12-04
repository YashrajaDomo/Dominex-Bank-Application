# Kestrel Bank — Architecture

Kestrel Bank is a retail-banking prototype built as **eight independently deployable microservices**, each with
its own codebase, container and data store, plus a React web client. A Generative-AI assistant answers policy
questions from documents held in **Azure Blob Storage** (RAG over a local **Qdrant** vector database) and explains a
customer's own transactions through **function calling**, using **Azure OpenAI** only.

## 1. Service map

```mermaid
flowchart TB
  UI["web-ui (React, nginx)\n:3000"] -->|/api/*| GW
  PM["Postman / curl"] --> GW
  GW["api-gateway :4000\nJWT check · routing · rate limit · correlation id"]
  GW -->|POST /auth/validate| AUTH
  GW --> AUTH["auth-service"] --> ADB[(auth-db\nPostgres)]
  GW --> CUS["customer-service"] --> CDB[(customer-db)]
  GW --> ACC["account-service"] --> AcDB[(account-db)]
  GW --> TRX["transaction-service"] --> TDB[(transaction-db\n+ outbox)]
  GW --> DOC["document-service"] --> BLOB[(Azure Blob Storage\ncontainer bank-policies)]
  GW --> AI["ai-assistant-service"]
  GW --> NOT["notification-service"] --> NDB[(notification-db)]
  ACC -->|REST: profile exists?| CUS
  TRX -->|REST: atomic balance moves| ACC
  TRX -- "transfer.completed / transfer.received" --> MQ{{RabbitMQ\nexchange bank.events}}
  AUTH -- "user.login" --> MQ
  MQ --> NOT
  AI --> QD[(Qdrant\nvector DB)]
  AI --> AIDB[(ai-db\naudit · escalations · ingestion registry)]
  AI -->|chat + embeddings| AOAI["Azure OpenAI"]
  AI -->|read blobs for ingestion| BLOB
  AI -->|tool: get_recent_transactions\n(caller identity)| TRX
  AI -->|list caller accounts| ACC
```

| Service | Responsibility | Owns |
|---|---|---|
| **api-gateway** | Single entry point. Validates bearer tokens **with auth-service** (60 s cache), strips client-supplied identity headers, forwards the verified identity (`x-user`) plus an internal service token, rate-limits (per user / per IP, stricter on login), hides every `/internal/*` route, aggregates `/system/health` | — |
| **auth-service** | Registration, login (bcrypt), JWT (HS256, 2 h) issue + validation, roles `CUSTOMER` / `ADMIN` (admin seeded from env), publishes `user.login` | `users` |
| **customer-service** | Profile, simulated e-KYC (only the last 4 characters of the ID are stored) | `customers` |
| **account-service** | Open/list/view accounts, 12-digit account numbers, recipient lookup with masked name. **Owns balances**: every balance movement runs in one DB transaction with row locks and an idempotency key | `accounts`, `balance_operations` |
| **transaction-service** | Deposit, withdraw, idempotent transfer, statements with running balance, transactional outbox → RabbitMQ | `transfers`, `ledger_entries`, `outbox` |
| **notification-service** | Consumes `transfer.*` and `user.login`, records in-app notifications (deduplicated on `eventId`), dead-letter queue for poison messages | `notifications` |
| **document-service** | ADMIN-only upload / list / download / delete of PDF, DOCX, TXT in Blob container `bank-policies` | Azure Blob Storage |
| **ai-assistant-service** | `/ai/chat`, `/ai/explain-transactions`, ingestion, prompt templates, guardrails, audit log, metrics, escalations | Qdrant collection + `ai_audit_log`, `escalations`, `ingested_documents`, `ingestion_runs` |

**Data ownership.** There is no shared database: six separate Postgres containers plus Qdrant. A service reads another
service's data only through that service's API, so it can change its schema, scale or fail on its own. The
transaction ledger stores account numbers as *copies* (denormalised, immutable facts), never as foreign keys into
another service's DB.

## 2. Request path, security and observability

1. The client sends `Authorization: Bearer <jwt>`. The gateway deletes any incoming `x-user` / `x-internal-token`
   header, validates the token with `auth-service` and forwards `x-user` (subject, role, email) and `x-internal-token`.
2. Every service rejects requests without the internal token (so the gateway cannot be bypassed) and enforces
   **ownership** itself, e.g. account-service returns `403` when `account.user_id ≠ caller`. This is defence in
   depth: the gateway authenticates and each service authorises.
3. **Correlation IDs**: the gateway accepts or creates `x-correlation-id`, returns it to the client and forwards it.
   Every service runs each request inside an `AsyncLocalStorage` context, so *every* JSON log line carries
   `correlationId` and `userId`. The id travels into RabbitMQ message properties and into the AI audit log.
4. **Errors** use one envelope everywhere: `{error:{code,message,details}, correlationId, timestamp}`.
   Service-to-service calls have timeouts (default 5 s), which map to `504 UPSTREAM_TIMEOUT` or `503 SERVICE_UNAVAILABLE`.
5. **Health**: every service exposes `/health` (including its DB, broker and vector DB checks). Compose uses these
   for health checks and start-up ordering.

## 3. Money movement and events

```mermaid
sequenceDiagram
  participant C as Client
  participant T as transaction-service
  participant A as account-service
  participant Q as RabbitMQ
  participant N as notification-service
  C->>T: POST /transactions/transfer {requestId,…}
  T->>T: INSERT transfers(request_id UNIQUE, PENDING)
  alt requestId already COMPLETED
    T-->>C: 200 {replayed:true} (no money moves)
  end
  T->>A: POST /internal/transfers {key:"trf:"+requestId}
  A->>A: BEGIN · advisory lock(key) · replay? · SELECT both rows FOR UPDATE (fixed order)<br/>check owner + funds · debit + credit · store result under key · COMMIT
  A-->>T: balances after
  T->>T: BEGIN · 2 ledger entries · status COMPLETED · 2 outbox rows · COMMIT
  T-->>C: 201 {transfer, balance}
  T--)Q: outbox relay publishes transfer.completed / transfer.received
  Q--)N: consume (idempotent on eventId) → notifications row
```

* **Atomic:** debit and credit change in one Postgres transaction inside account-service, the service that owns
  balances. A `CHECK (balance >= 0)` constraint is the last line of defence.
* **Idempotent:** the `requestId` is claimed with a unique constraint. A replay returns the original result. A
  concurrent duplicate (e.g. a double click) is serialised by the advisory lock on the same key, so money moves
  exactly once. The smoke test sends the same transfer three times, twice concurrently.
* **Crash safety:** if transaction-service fails after account-service committed, the transfer stays `PENDING`. A
  retry with the same `requestId` replays the stored account-service result and completes the ledger. Business
  failures (insufficient funds) are recorded as `FAILED`.
* **Decoupled notifications:** events are written to the **outbox** in the same transaction as the ledger, then
  relayed asynchronously. The transfer API never waits for notification-service. If notification-service or
  RabbitMQ is down, events stay in the outbox or queue and are delivered later. Consumers ack after the DB write and
  deduplicate on `eventId` (at-least-once delivery, effectively-once effect).

## 4. AI flow

```mermaid
flowchart LR
  Q[question] --> RL[per-user rate limit] --> SZ[max 2,000 chars] --> PII[mask PII] --> INJ{injection?}
  INJ -- yes --> BLK[blocked + audit]
  INJ -- no --> HUM{asks for human?} -- yes --> ESC[escalation ticket]
  HUM -- no --> SC{scope check} -- action / advice / other customer / off-topic --> REF[refusal]
  SC -- in scope --> INT{about my transactions?}
  INT -- yes --> TOOL[chat + tool get_recent_transactions\nownership-checked, caller identity] --> OUT
  INT -- no --> EMB[embed masked question] --> VS[Qdrant top-k] --> TH{score ≥ threshold?}
  TH -- no --> NF["not found — model NOT called"]
  TH -- yes --> PR[prompt template vN + context S1..Sk] --> LLM[Azure OpenAI JSON mode] --> VAL[zod validation\ncitations ⊆ retrieved] --> OUT[output guardrails:\ncanary leak · PII · grounding · confidence]
  OUT --> AUD[(audit log)]
```

**Ingestion** (`POST /ai/ingest`, ADMIN) lists the Blob container and downloads each blob. It skips the blob if
its SHA-256 and chunk settings are unchanged. Otherwise it extracts text page by page (PDF, DOCX page breaks, TXT
`=== Page N ===` markers), splits it into token-sized chunks with overlap (no chunk spans pages), embeds them in
batches of 16, deletes the blob's old points and upserts new ones with **deterministic ids**. It purges vectors for
deleted blobs. Each point stores `document_name, blob_path, page, chunk_id, chunk_index, upload_date, content_hash,
token_count, chunk_size, text`. Chunks that contain injection patterns are flagged and never retrieved (protection
against indirect prompt injection).

**Function calling vs. pasting data into the prompt:** the model only *asks* for `get_recent_transactions(account_id)`.
The service checks that `account_id` is one of the caller's accounts (from account-service), then fetches the data
**with the caller's identity**. transaction-service re-checks ownership, and only minimised fields (last 4 digits,
masked descriptions) go back to the model. The model never sees anyone else's data, and a prompt injection cannot
widen access, because authorisation sits in code, not in the prompt.

## 5. Deployment

`docker compose up -d --build` starts 6 Postgres instances, RabbitMQ, Qdrant, 8 services and the web UI. Health
checks plus `depends_on: condition: service_healthy` order the start-up. Configuration and secrets come only from
`.env` (git-ignored); `.env.example` holds placeholders. Containers run as the non-root `node` user, with
log rotation and `restart: unless-stopped`. Prompts are mounted read-only from `./prompts`.

**Moving to a managed environment (e.g. AKS / Azure Container Apps):** use one container app per service and
managed PostgreSQL (Flexible Server) per service. Swap RabbitMQ for Azure Service Bus (same outbox pattern). Qdrant
becomes a managed cluster, or Azure AI Search. Secrets move to Key Vault with **managed identity** for Blob and
Azure OpenAI (no keys). Ingress with WAF replaces the gateway's edge role. Autoscaling follows HTTP and queue depth.
Logs go to Azure Monitor / Application Insights, where the existing correlation ids give end-to-end traces. Rate
limits move to a shared store (Redis), since the in-memory per-user window only covers one replica.
