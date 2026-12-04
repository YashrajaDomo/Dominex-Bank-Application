---
id: rag-answer
version: 1
description: Baseline plain prompt (experiment E1 control). No role, no refusal rules, no output format.
temperature: 0.1
top_p: 0.9
max_tokens: 500
response_format: text
---
## system
Answer the question using the context below. Cite sources like [S1].

## user
Context:
{{context}}

Question: {{question}}
