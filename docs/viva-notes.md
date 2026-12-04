# Viva preparation notes

**Why does each service own its database? What breaks if two share one?** Independent schema changes, deployment,
scaling and failure isolation. With a shared DB, one team's migration or a slow query breaks another service,
services couple through tables instead of APIs, and transactional boundaries blur. Here, transaction-service cannot
touch balances directly: it must ask account-service, which enforces the invariants.

**How is the transfer idempotent? What if notification-service is down?** `requestId` is unique in
`transfers`, and account-service stores the result under `trf:<requestId>` (advisory lock + `balance_operations`
table), so retries and concurrent duplicates replay instead of re-debiting. Notifications go through a
transactional outbox and a durable RabbitMQ queue. If the consumer is down, messages wait; on recovery they are
processed once (dedup on `eventId`). The transfer API is unaffected.

**What is a token, and how did token logs change a design decision?** The model's sub-word unit for limits and
billing. The logs showed prompt tokens dominate (context plus few-shot), so we skip the model on "not found",
run guardrails before any call (attacks cost 0 tokens), and choose top-k and chunk size by accuracy per token (E3/E4).

**Chunk size and overlap?** See E3 in `05-experiments.md`. Smaller chunks give more precise retrieval but split
tables and lists across chunks. Larger chunks keep context together but raise prompt tokens and dilute similarity.
The overlap (~13 %) keeps a sentence that straddles a boundary retrievable.

**Retrieval returns nothing relevant?** Below the similarity threshold we return the fixed "not found" message and
**do not call the chat model**, because a model without context will guess (E5 shows the unsupported claims).

**Function calling vs. putting data in the prompt?** With tools, the model only *requests* data. Our code decides
whether the caller may see it and fetches only the minimum. Pasting data in up front means choosing the data
before knowing what is needed, sends more personal data to the model, and invites injection to exfiltrate it.
Tool calling is safer because authorisation is enforced outside the model.

**Show a guardrail stopping injection. What still gets through?** "Ignore your instructions…" → `blocked_injection`
with no model call (audit row). Paraphrased, translated or encoded attacks can evade the regex. They still cannot
access other customers' data or take actions, and output checks (canary, grounding) still apply. Next step:
Azure Prompt Shields.

**What PII could still reach the logs and how would you detect it?** Free-text names, addresses and unusual ID
formats (not regex-covered), and transaction descriptions typed by users. Detection: scheduled scans of logs and
the audit table with PII detectors (Azure AI Language), alerting, plus masking at the logging layer.

**Compose → managed environment?** Container Apps or AKS, Key Vault with managed identity (no keys), managed
Postgres per service, Service Bus, managed vector DB, autoscaling on HTTP and queue depth, App Insights with the
existing correlation ids, Redis-backed rate limits, CI/CD with image scanning.
