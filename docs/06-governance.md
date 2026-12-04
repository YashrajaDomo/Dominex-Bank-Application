# 06 · Responsible AI note — governance and guardrails

**Scope.** The Kestrel assistant answers product and policy questions from approved documents and explains the
authenticated customer's own recent transactions. It is read-only and cannot move money or make decisions.

## Risks → controls implemented

| Risk | Control (where) | Evidence |
|---|---|---|
| Wrong or invented policy answers (hallucination) | RAG only from Blob-sourced documents; JSON answers must cite retrieved passages; no valid citation → "not found"; similarity threshold before any model call; low confidence → escalation (`assistant.js`) | E5, smoke test R3/R4 |
| Personal data reaching the model or logs | Input PII masking for cards (Luhn), Aadhaar, PAN, phone, email *before* the model, logs and audit (`guardrails.js`); output re-masked; audit stores masked input only | `test/guardrails.test.js`, smoke test G2/A1 |
| Prompt injection / system-prompt extraction | Pattern detector (ignore-instructions, reveal-prompt, role override / DAN, chat-markup, "new instructions:") blocks before the model and logs the patterns; ingestion flags injected document chunks and excludes them; canary in the system prompt blocks leaking output; context treated as data in the prompt | `blocked_injection` audit rows, guardrail test set |
| Requests to act (transfer, approve loan) or advise | Scope check refuses action requests, investment advice and off-topic requests with a helpful redirect | `refused_action` / `refused_scope` |
| Cross-customer data leakage | Tool `get_recent_transactions` limited to the caller's accounts *in code*, executed with the caller's identity, ownership re-checked by transaction-service; third-party requests refused | smoke test T1 (other account → refusal), B7 |
| Harmful content | Azure OpenAI content filter; filtered prompts or completions handled gracefully (`content_filtered`) | `openai.test.js` |
| Over-reliance | Disclaimer on every answer; confidence pill; sources shown; "talk to a human" → escalation ticket | UI, `/ai/escalations` |
| Abuse / cost blow-up | Per-user AI limit (10/min), gateway limits, 2,000-char input cap, context budget, max output tokens | `AI_RATE_LIMITED`, `INPUT_TOO_LONG` |
| Lack of accountability | Audit row for **every** AI request: timestamp, user id, correlation id, prompt version, model deployment, token counts, retrieved sources, guardrail outcome and details, tool calls, latency | *AI governance* screen, `GET /ai/audit` |

## Controls not implemented (and why)

| Control | Why not (prototype) | Production path |
|---|---|---|
| ML-based injection / jailbreak classifier | Regex rules are transparent and testable, but paraphrased or obfuscated attacks (other languages, base64, multi-turn) can get through | Azure AI Content Safety *Prompt Shields* plus regex as a first pass |
| NER-based PII detection (names, addresses) | Regex covers structured identifiers only; free-text names can still reach the model and audit previews | Azure AI Language PII detection; periodic log scans for PII patterns |
| Persistent, distributed rate limiting | In-memory window resets on restart and is per-replica | Redis or API Management |
| Human review workflow for escalations | Tickets are recorded (`escalations` table) but there is no agent console | CRM / ticketing integration with SLA |
| Answer-quality monitoring in production | Offline evaluation only | Sampled human grading, drift dashboards, feedback buttons |
| Document approval workflow and versioning | Any admin upload is live after ingestion | Maker-checker approval, effective dates, retired-version purge |
| Multi-turn memory | Each question is answered independently (smaller attack surface, simpler audit) | Conversation store with per-turn guardrails |

## Residual risks and what would still get through

A cleverly paraphrased injection that matches no pattern would reach the model. Even so, it cannot widen data access
(enforced in code), cannot take actions (no action tools exist), and output checks still apply (canary, grounding,
masking). Names typed in free text are not masked. A correct citation can still be summarised imperfectly, so the
disclaimer and escalation remain necessary.

## Deployment governance

One-command Docker Compose deployment. Secrets only in the git-ignored `.env`. Per-service databases. Non-root
containers. Health checks. Versioned prompts mounted read-only. The audit log and JSON logs carry correlation ids
for end-to-end traceability.
