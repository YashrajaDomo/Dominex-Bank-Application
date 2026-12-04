# 01 · Generative AI use cases for Kestrel Bank

Generative AI is useful where customers need **language**: explaining long policy documents, translating account
data into plain words, drafting. It is risky wherever an answer must be **exact, authorised or binding**. We pick
use cases where a grounded or tool-backed answer adds value and where a wrong answer can be caught or contained.

## Candidate use cases

| # | Use case | Value | Data needed | Risk if wrong |
|---|---|---|---|---|
| 1 | **Policy & product Q&A (RAG)** — *implemented* | 24×7 answers to fee, limit, eligibility and dispute questions; fewer branch and call-centre contacts; consistent with approved wording | Approved policy documents (Blob Storage), embeddings, vector index | Wrong fee or deadline given to a customer → complaints, mis-selling, regulatory exposure. **Mitigated** by answering only from retrieved passages, citations, "not found" below a similarity threshold, escalation |
| 2 | **Plain-language explanation of my recent transactions** — *implemented* | Customers understand debits and credits, transfers and running balance without reading raw statements; fewer "what is this charge?" calls | The authenticated customer's own ledger entries, via a tool | Leaking another customer's data or inventing transactions. **Mitigated** by function calling with ownership checks in code, minimised data, refusal if the tool returned nothing |
| 3 | Dispute / complaint intake assistant | Collects structured details (date, amount, merchant) and drafts the dispute form in the first contact | Transaction data, dispute procedure | Missed deadlines or incomplete forms; must never promise outcomes |
| 4 | Relationship-manager email drafting | Faster, consistent replies to customers | CRM notes, product sheets | Tone or factual errors sent under the bank's name → human must approve every draft |
| 5 | Internal policy search for branch staff | Staff find the current rule quickly | Internal circulars | Out-of-date circular cited → version metadata and review dates required |
| 6 | Fraud-alert explanation | Explains why a payment was held | Fraud-model reason codes | Revealing detection logic to fraudsters; must stay generic |

**Selected for this prototype:** (1) policy and product Q&A via RAG and (2) explanation of the logged-in customer's
recent transactions. Both are read-only, can be grounded in verifiable sources (documents or tool output), and fail
safely ("not found" / escalate).

## What generative AI must NOT do in this bank

* **Move money or change state:** no transfers, payments, account opening or closing, card blocking, limit changes.
  These need authenticated, auditable, deterministic flows (the app's *Move money* screens), not a language model.
* **Make or signal credit decisions:** no loan approval, eligibility verdicts or pricing promises. Credit is
  regulated and must be explainable.
* **Give financial, investment or tax advice** (which stock or fund to buy, whether to prepay a loan).
* **Disclose any customer's data** other than the authenticated customer's own, or reveal internal prompts,
  configuration or other confidential information.
* **Answer from general knowledge** about the bank's products. If it is not in an approved document, it says so.
* **Be the final authority:** answers carry a disclaimer, and a human escalation path exists.
