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

The table shows the values the templates declare. They apply as written to classic chat models (GPT-4o / 4.1 family).

### Our deployment: gpt-5-nano (a reasoning model)

gpt-5-nano works differently, and the configuration reflects that:

| Parameter | gpt-5-nano behaviour | Our setting |
|---|---|---|
| `temperature`, `top_p` | **Not supported**: the model always uses its default sampling. Sending them returns a 400 error | `AZURE_OPENAI_OMIT_SAMPLING=true`: the client leaves them out. Template values are kept for portability to classic models |
| `max_tokens` | Replaced by **`max_completion_tokens`**, which counts the model's hidden **reasoning tokens** *plus* the visible answer | `AZURE_OPENAI_USE_MAX_COMPLETION_TOKENS=true` and a floor of `AZURE_OPENAI_MIN_COMPLETION_TOKENS=2000`, so reasoning cannot exhaust the budget and leave an empty answer (the client logs a warning if that happens) |
| `reasoning_effort` | `minimal` · `low` · `medium` · `high`: how much the model "thinks" before answering. More effort costs more reasoning tokens (billed as output) and adds latency | `AZURE_OPENAI_REASONING_EFFORT`, chosen by experiment E2 (which compares effort levels, because temperature cannot vary on this model) |

Reasoning tokens are billed but invisible. The client logs `reasoningTokens` (from
`usage.completion_tokens_details.reasoning_tokens`) for every call, so their cost is part of the token analysis.
If the deployment changes back to a classic model, setting the two flags to `false` restores temperature, top_p and
`max_tokens` with no code change. The client also detects these errors at runtime and adapts automatically.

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
| Final config (F run), 21 answered policy questions | gpt-5-nano | 2,211 | 67 | $0.05 / $0.40 | **≈ $0.14** |
| Final config, evaluation-set mix (25 model calls + 10 guardrail cases at 0 tokens) | gpt-5-nano | 1,600 (avg over all 35) | 48 | $0.05 / $0.40 | **≈ $0.10** |
| Baseline (600-token chunks, k=4) for comparison | gpt-5-nano | 1,977 | 59 | $0.05 / $0.40 | ≈ $0.12 |

Embedding the question adds about 20 tokens at $0.02 per 1M, which is under $0.001 per 1,000 questions. Prices are
the values configured in `.env`; check them against the Azure pricing page for your region before quoting. Completion
tokens include reasoning tokens. With `reasoning_effort=minimal` these are close to zero, while `medium` adds about
185 tokens per call (E2). Latency for the final configuration averaged 8.6 s on the shared low-quota deployment.

**How token logs drove design decisions:**
* A RAG call is roughly 90 % prompt tokens (system prompt + few-shot + context). So top-k and chunk size, not
  answer length, drive cost. E3 and E4 are evaluated on accuracy *per token*.
* The "not found" path skips the chat call entirely (embedding only, a few dozen tokens).
* Input guardrails run before any model call, so attacks and off-topic requests cost **0 tokens** (visible in the audit log).
