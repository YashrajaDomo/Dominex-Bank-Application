# Dominex Bank – API Reference

All client traffic goes through **api-gateway** (`http://localhost:4000`). The web UI (`http://localhost:3000`)
proxies `/api/*` to the gateway (the `/api` prefix is stripped by nginx).

* Auth: `Authorization: Bearer <jwt>` on every route except `POST /auth/register`, `POST /auth/login`,
  `GET /health`, `GET /system/health`.
* Every response carries an `x-correlation-id` header. Clients may send their own `x-correlation-id`.
* Money amounts are JSON numbers in rupees (INR) with at most 2 decimals.
* Timestamps are ISO-8601 strings (UTC).

## Error format (all services)

```json
{ "error": { "code": "INSUFFICIENT_FUNDS", "message": "Insufficient available balance", "details": {} },
  "correlationId": "…", "timestamp": "2026-12-04T10:00:00.000Z" }
```

Common codes: `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `VALIDATION_ERROR` (400),
`CONFLICT` (409), `RATE_LIMITED` (429), `UPSTREAM_TIMEOUT` (504), `SERVICE_UNAVAILABLE` (503).

## Auth – auth-service

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/auth/register` | `{email, password, fullName}` (password ≥ 8 chars) | `201 {token, expiresIn, user}` |
| POST | `/auth/login` | `{email, password}` | `200 {token, expiresIn, user}` |
| GET | `/auth/me` | – | `200 {user}` |

`user = {id, email, fullName, role: "CUSTOMER" | "ADMIN", createdAt}`

## Customers – customer-service

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/customers` | `{fullName, phone, dateOfBirth (YYYY-MM-DD), address, city}` | `201 profile` (409 if exists) |
| GET | `/customers/me` | – | `200 profile` or `404 PROFILE_NOT_FOUND` |
| PUT | `/customers/me` | any of `{fullName, phone, address, city}` | `200 profile` |
| POST | `/customers/me/kyc` | `{documentType: "AADHAAR"\|"PAN"\|"PASSPORT", documentNumber}` | `200 profile` (simulated e-KYC → `VERIFIED`) |
| GET | `/customers` | ADMIN only | `200 profile[]` |

`profile = {id, userId, email, fullName, phone, dateOfBirth, address, city, kycStatus: "PENDING"|"VERIFIED"|"REJECTED", kycDocumentType, kycDocumentLast4, createdAt, updatedAt}`

## Accounts – account-service

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/accounts` | `{type: "SAVINGS"\|"CURRENT", nickname?}` | `201 account` (requires a customer profile) |
| GET | `/accounts` | – | `200 account[]` (own accounts only) |
| GET | `/accounts/{id}` | – | `200 account`, `403` if not owner, `404` |
| GET | `/accounts/lookup?accountNumber=…` | – | `200 {accountNumber, type, holderName (masked e.g. "R**** S****")}` |

`account = {id, accountNumber (12 digits), type, nickname, balance, currency: "INR", status: "ACTIVE", holderName, createdAt}`

## Transactions – transaction-service

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/transactions/deposit` | `{accountId, amount, description?}` | `201 {transaction, balance}` |
| POST | `/transactions/withdraw` | `{accountId, amount, description?}` | `201 {transaction, balance}`; `400 INSUFFICIENT_FUNDS` |
| POST | `/transactions/transfer` | `{fromAccountId, toAccountNumber, amount, description?, requestId}` | `201 {transfer, balance, replayed:false}`; same `requestId` again → `200 {…, replayed:true}` (no double debit) |
| GET | `/transactions/recent?limit=10` | – | `200 entry[]` across own accounts, newest first |
| GET | `/accounts/{id}/statement?from=YYYY-MM-DD&to=YYYY-MM-DD` | – | `200 {account, entries: entry[], openingBalance, closingBalance}` newest first |

`entry = {id, accountId, accountNumber, type: "DEPOSIT"|"WITHDRAWAL"|"TRANSFER_OUT"|"TRANSFER_IN", direction: "CREDIT"|"DEBIT", amount, balanceAfter, description, counterpartyAccountNumber, reference, createdAt}`

`transfer = {id, requestId, status: "COMPLETED", fromAccountId, fromAccountNumber, toAccountNumber, amount, description, createdAt}`

## Notifications – notification-service

| Method | Path | Response |
|---|---|---|
| GET | `/notifications` | `200 notification[]` newest first |
| POST | `/notifications/{id}/read` | `200 notification` |
| POST | `/notifications/read-all` | `200 {updated}` |

`notification = {id, type: "TRANSFER_COMPLETED"|"TRANSFER_RECEIVED"|"LOGIN", title, message, read, createdAt}`

## Documents – document-service (ADMIN)

| Method | Path | Body | Response |
|---|---|---|---|
| POST | `/documents` | multipart/form-data, field `file` (PDF/DOCX/TXT, ≤ 10 MB) | `201 document` |
| GET | `/documents` | – | `200 document[]` |
| GET | `/documents/{name}` | – | file download |
| DELETE | `/documents/{name}` | – | `204` |

`document = {name, size, contentType, lastModified, etag, blobPath}`

## AI Assistant – ai-assistant-service

| Method | Path | Body | Notes |
|---|---|---|---|
| POST | `/ai/chat` | `{message, accountId?}` | Policy Q&A (RAG) or transaction explanation (tool calling) |
| POST | `/ai/explain-transactions` | `{accountId?, count? (default 3)}` | Always uses the `get_recent_transactions` tool |
| POST | `/ai/ingest` | `{force?: boolean}` | ADMIN. Ingest / re-ingest from Blob Storage |
| GET | `/ai/ingest/status` | – | ADMIN. Vector collection statistics |
| GET | `/ai/audit?limit=50` | – | ADMIN. Audit log |
| GET | `/ai/metrics` | – | ADMIN. Token totals and cost estimate |
| GET | `/ai/escalations` | – | ADMIN. Human escalation queue |
| GET | `/ai/config` | – | Active, non-secret AI configuration |

AI response:

```json
{
  "type": "rag | not_found | refusal | blocked | escalation | transactions | error",
  "answer": "string",
  "sources": [{ "document": "Fees and Charges Schedule.pdf", "page": 2, "chunkId": "…", "score": 0.83, "snippet": "…" }],
  "confidence": "high | medium | low",
  "escalated": false,
  "guardrails": { "piiMasked": true, "piiTypes": ["CARD_NUMBER"], "injectionDetected": false, "scope": "in_scope | out_of_scope | action_request", "outcome": "allowed | blocked_injection | refused_scope | refused_action | not_found | content_filtered | escalated" },
  "maskedMessage": "My card is [CARD_NUMBER] …",
  "toolCalls": [{ "name": "get_recent_transactions", "arguments": { "account_id": "…", "limit": 3 }, "status": "executed | denied", "resultCount": 3 }],
  "usage": { "promptTokens": 812, "completionTokens": 96, "totalTokens": 908, "estimatedCostUsd": 0.00021 },
  "model": "gpt-4o-mini",
  "promptVersion": "rag-answer@3",
  "latencyMs": 1430,
  "disclaimer": "AI-generated response for information only. Not financial advice.",
  "correlationId": "…"
}
```

## System

| Method | Path | Response |
|---|---|---|
| GET | `/health` (every service) | `{status: "healthy", service, checks: {...}}` |
| GET | `/system/health` (gateway) | `{status, services: [{name, status, latencyMs}]}` |
