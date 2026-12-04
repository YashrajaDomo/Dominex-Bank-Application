# 03 · Prompt engineering & Azure OpenAI APIs

## Versioned templates (`/prompts`)

Prompts are files, not strings in code: `<id>.v<version>.md` with front matter (id, version, description,
temperature, top_p, max_tokens, response_format) and `## system`, `## example_user` / `## example_assistant`
(few-shot, repeatable) and `## user` sections with `{{placeholders}}`. The active versions are chosen by env
(`PROMPT_RAG_VERSION`, `PROMPT_EXPLAIN_VERSION`). Each response and audit entry records the exact `promptVersion`
(e.g. `rag-answer@3`), so every answer can be traced to the template that produced it.

| Template | Purpose |
|---|---|
| `rag-answer.v1.md` | Plain baseline: "answer from the context" (E1 control) |
| `rag-answer.v2.md` | Structured system prompt: role, scope, grounding rule, refusals, tone, JSON format |
| `rag-answer.v3.md` | v2 + 3 few-shot examples (single source, multi-source, *not in context*). **Default** |
| `transaction-explainer.v1.md` | Tool-using explainer with JSON output and one few-shot example |
| `model-only.v1.md` | No-retrieval baseline used only by experiment E5 |

The v2/v3 system prompt defines **role**, **tone**, **allowed scope**, **refusal behaviour** and the rule
**"Answer ONLY from the provided context passages"**. It also says to treat context text as data and ignore
instructions found inside it, and it contains a confidential random canary. If the canary ever appears in output,
the output guardrail blocks the answer (system-prompt leak detection).

## Structured output and validation

RAG answers use Azure OpenAI JSON mode (`response_format: json_object`) with the schema
`{"answer", "sources", "confidence", "answerable"}`. The service validates the output with **zod**. Invalid JSON gets
one corrective retry, and then the answer is not trusted. Cited labels must be a subset of the passages actually
retrieved (`S1…Sk`); hallucinated citations are dropped and recorded. **If no valid source remains, no answer is
returned** ("not found"). The API response then maps sources to `{document, page, chunkId, score, snippet}`.

## Function calling

`get_recent_transactions(account_id, limit)` is declared as a tool. `/ai/explain-transactions` forces the tool on
the first turn; `/ai/chat` lets the model choose (`tool_choice: auto`) when the question is about the customer's own
activity. For each tool call the service (1) checks the `account_id` against the caller's accounts fetched from
account-service, denying and logging anything else, (2) executes the call with the **caller's identity** against
transaction-service, which re-checks ownership, (3) returns minimised data, and (4) sends a second chat call to
produce the plain-language JSON answer. Every tool call (name, arguments, status, row count) appears in the
response and in the audit log.

## Error handling (Azure OpenAI)

`services/ai-assistant-service/src/openai.js`, unit-tested in `test/openai.test.js` (`npm test`):

| Condition | Behaviour |
|---|---|
| **429** rate limit | Retry up to 4× honouring `retry-after-ms` / `retry-after`, else exponential back-off (1, 2, 4, 8 s + jitter). Then `AI_RATE_LIMITED` (HTTP 429) with a friendly message |
| 5xx | Same retry policy, then `AI_UPSTREAM_ERROR` (502) |
| **Timeout** | `AbortSignal.timeout(AZURE_OPENAI_TIMEOUT_MS=30000)`, retried, then `AI_TIMEOUT` (504) |
| **Content filter** on prompt (400 `content_filter`) or completion (`finish_reason: content_filter`) | Not retried. The customer gets a polite refusal; audit outcome `content_filtered` |
| 401/403/404 | Not retried. Clear message (credentials / deployment name / API version) |
| Unsupported `max_tokens` / `temperature` | Auto-adapts once and continues |
