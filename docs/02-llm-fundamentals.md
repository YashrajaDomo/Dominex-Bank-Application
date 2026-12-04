# 02 · LLM fundamentals in practice

## Tokens, context window, hallucination and grounding

A **token** is the unit the model reads and writes: roughly ¾ of an English word (₹, digits and Indian names often
split into several tokens). Everything is metered and limited in tokens. A request's **context window** must hold
the system prompt, few-shot examples, retrieved passages, the question *and* the reserved space for the answer
(`max_tokens`). Text that does not fit is silently unavailable to the model, so more context is not free: it costs
money and latency and can dilute attention.

A model generates the most *plausible* continuation, not the *true* one. When it lacks a fact it can produce fluent,
confident and wrong text (**hallucination**): an invented fee, a wrong dispute window, a policy that does not exist.
In a bank this is a conduct and compliance risk, not a cosmetic one. **Grounding** answers in retrieved, approved
passages, requiring citations, and refusing when retrieval finds nothing turns "what does the model believe" into
"what does the document say". It also makes every answer auditable. Our experiment E5 measures the difference.

## How the service handles it

| Concern | Implementation |
|---|---|
| **Token logging** | Every Azure OpenAI call logs `promptTokens`, `completionTokens`, `totalTokens` read from the API **`usage`** field, plus latency, retries, finish reason and estimated cost (`openai.js → "llm call"` log line). Totals per request are returned in the API response (`usage`) and stored in the audit log; `/ai/metrics` aggregates them. Embedding tokens are tracked separately. |
| **Input size limit** | `MAX_INPUT_CHARS=2000`. Longer questions are **rejected** with `400 INPUT_TOO_LONG` and a message stating the limit. We reject rather than truncate because cutting a question can change its meaning. 2,000 chars ≈ 400–500 tokens, enough for any genuine banking question while capping cost and limiting room for injection payloads. |
| **Context budget** | Retrieved chunks are added until `MAX_CONTEXT_TOKENS=6000` is reached (counted locally with the `o200k_base` tokenizer used by GPT-4o-family models). This keeps the request well inside the context window and makes cost predictable. |
| **Configurable parameters** | `TEMPERATURE`, `TOP_P`, `MAX_OUTPUT_TOKENS` via env. Each prompt template also declares its own defaults in front matter; per-request overrides are only possible through the admin experiment endpoint. |

| Task | temperature | top_p | max_tokens | Why |
|---|---|---|---|---|
| Policy Q&A (`rag-answer@3`) | **0.1** | 0.9 | 500 | Facts must be reproduced exactly and consistently. Low temperature minimises paraphrase drift and invented detail (see E2). |
| Transaction explanation (`transaction-explainer@1`) | **0.3** | 0.9 | 450 | Data comes from the tool, so wording can be a little more natural without risking facts. |
| Model-only baseline (`model-only@1`, experiments only) | 0.1 | 0.9 | 500 | Same settings as RAG, so E5 changes only the grounding variable. |

Newer reasoning models reject `max_tokens` / `temperature`. The client detects that error and adapts
(`max_completion_tokens`, model-default sampling) and logs a warning, so a deployment change needs no code change.

## Cost per 1,000 questions

Formula (prices in USD per 1M tokens, set in `.env` from the Azure OpenAI pricing page for **your** deployment and region):

```
cost/question = (avg_prompt_tokens × PRICE_INPUT + avg_completion_tokens × PRICE_OUTPUT + avg_embedding_tokens × PRICE_EMBEDDING) / 1,000,000
cost/1,000 questions = 1,000 × cost/question
```

`GET /ai/metrics` (and the *AI governance* screen) computes this live from the audit log's token counts. Blocked and
refused requests cost nothing because they never reach the model, so they lower the average, as in real traffic.

| Measured on | Chat deployment | Avg prompt tok | Avg completion tok | Price in / out (per 1M) | Cost / 1,000 questions |
|---|---|---|---|---|---|
| _fill in after running the evaluation set_ | | | | | |

**How token logs drove design decisions:**
* A RAG call is roughly 90 % prompt tokens (system prompt + few-shot + context). So top-k and chunk size, not
  answer length, drive cost. E3 and E4 are evaluated on accuracy *per token*.
* The "not found" path skips the chat call entirely (embedding only, a few dozen tokens).
* Input guardrails run before any model call, so attacks and off-topic requests cost **0 tokens** (visible in the audit log).
