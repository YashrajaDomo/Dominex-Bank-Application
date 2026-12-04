# Submission checklist

Every submission item, how it was verified, and where the evidence is. Screenshot numbers refer to
[`docs/screenshots/`](screenshots/README.md). All results below come from real runs on 2026-12-04 against Azure
OpenAI (`gpt-5-nano`, `text-embedding-3-small`) and Azure Blob Storage (account `yashrajbank`, container
`bank-policies`).

| # | Item | Status | How it was verified | Evidence |
|---|---|---|---|---|
| 1 | Repository link with commit history | ☑ | Pushed with full history to **https://github.com/YashrajaDomo/Dominex-Bank-Application** (branch `main`). Work is committed in small, described steps | [`../GITHUB_REPOSITORY.txt`](../GITHUB_REPOSITORY.txt) · `git log --oneline` |
| 2 | README tested on a clean clone | ☑ | Fresh `git clone` into an empty folder → only `.env` supplied → `docker compose up -d --build` (all 17 containers healthy in 2 min 18 s) → `node scripts/smoke-test.js` **20/20** → AI unit tests **23/23** → teardown | [README](../README.md) · log below |
| 3 | `docker compose up` starts every service | ☑ | 8 services + 6 Postgres + RabbitMQ + Qdrant + web UI, all `healthy`; gateway aggregates health | [01](screenshots/01-docker-compose-up-every-service-running-and-healthy.png) · [02](screenshots/02-system-status-page-all-8-services-healthy.png) · [03](screenshots/03-gateway-health-aggregation-and-correlation-id.png) |
| 4 | Core banking acceptance checks B1–B7 pass | ☑ | `node scripts/smoke-test.js` → B1–B7 PASS (also on the clean clone) and the UI journey in screenshots 06–32 | see the B1–B7 table below |
| 5 | Five or more documents in Azure Blob Storage | ☑ | 6 policy documents (3 PDF, 2 DOCX, 1 TXT) in `bank-policies`; the 7th (FD policy) uploaded live in the demo | [33](screenshots/33-azure-blob-storage-policy-documents-in-container-bank-polici.png) · [34](screenshots/34-knowledge-base-documents-in-blob-storage-and-vector-index-st.png) · [37](screenshots/37-upload-a-new-policy-document-pdf-to-blob-storage.png) |
| 6 | Vector DB populated; ingestion re-run does not duplicate chunks | ☑ | Qdrant `bank_policies`: 51 chunks from 6 documents (57 with the demo upload). Normal re-run: all `unchanged`, count unchanged. Forced re-run: same count (deterministic point ids, delete-then-upsert per blob). Smoke test R2 | [35](screenshots/35-qdrant-dashboard-bank-policies-collection.png) · [36](screenshots/36-qdrant-collection-info-and-a-stored-chunk-with-its-metadata.png) · [38](screenshots/38-ingestion-run-new-document-indexed-others-unchanged.png) · [39](screenshots/39-re-run-ingestion-all-documents-unchanged-vectors-57-57-no-du.png) · [40](screenshots/40-re-ingestion-is-idempotent-deterministic-point-ids-delete-th.png) |
| 7 | Cited answers and "not found" behaviour | ☑ | Answers cite document and page. A document uploaded live is answerable right after ingestion. A question outside the documents gets the fixed "not found" reply. Smoke tests R3, R4 | [42](screenshots/42-cited-answer-from-the-savings-account-terms.png) · [43](screenshots/43-cited-answer-from-the-newly-uploaded-fd-policy.png) · [44](screenshots/44-not-in-the-documents-safe-not-found-without-guessing.png) |
| 8 | Token usage logged for every AI call | ☑ | Every Azure OpenAI call logs prompt, completion, reasoning and total tokens, latency, estimated cost and correlation id. The totals are stored per request in the audit log and aggregated in *AI governance* | [55](screenshots/55-token-usage-logged-for-every-azure-openai-call-ai-assistant-.png) · [52](screenshots/52-ai-governance-tokens-cost-per-1-000-questions-outcomes-activ.png) · [53](screenshots/53-audit-record-detail-masked-question-outcome-tokens-correlati.png) |
| 9 | PII masking and injection blocking | ☑ | Card and phone numbers replaced by `[CARD_NUMBER]` / `[PHONE]` before the model, the logs and the audit trail. Injection blocked before any model call (0 tokens). Smoke tests G1, G2; guardrail set G 10/10; unit tests | [45](screenshots/45-pii-masked-before-the-model-the-logs-and-the-audit-trail.png) · [46](screenshots/46-prompt-injection-blocked-before-any-model-call.png) · [47](screenshots/47-action-request-refused-the-assistant-cannot-move-money.png) · [48](screenshots/48-request-for-another-customer-s-data-refused.png) · [49](screenshots/49-financial-advice-out-of-scope-refused.png) · [50](screenshots/50-escalation-to-a-human-ticket-created.png) |
| 10 | Audit log sample, no unmasked PII | ☑ | 25 latest audit records exported and scanned for card, Aadhaar, PAN, mobile and email patterns: **0 matches**. Only masked placeholders are present | [`evidence/audit-log-sample.json`](evidence/audit-log-sample.json) · [`evidence/audit-pii-scan.txt`](evidence/audit-pii-scan.txt) · [56](screenshots/56-audit-log-sample-scanned-for-unmasked-pii.png) |
| 11 | Experiment log E1–E5 and a final configuration | ☑ | E1 prompt, E2 reasoning effort, E3 chunk size, E4 top-k, E5 RAG vs model-only, plus E6 threshold, F combined confirmation and G guardrails. Final configuration with evidence per setting | [`../eval/experiment-log.csv`](../eval/experiment-log.csv) · [`05-experiments.md`](05-experiments.md#final-configuration-and-justification) · [`../eval/results/`](../eval/results/) |
| 12 | No secrets in the repository (checked) | ☑ | `node scripts/check-secrets.js`: `.env` ignored and never committed. Every tracked file and every historical file version scanned for key patterns and for the real `.env` values: none found | output below |
| 13 | Architecture document, governance note, Postman collection | ☑ | — | [`architecture.md`](architecture.md) · [`06-governance.md`](06-governance.md) · [`../postman/dominex-bank.postman_collection.json`](../postman/dominex-bank.postman_collection.json) (52 requests) |

## B1–B7 core banking

| Check | What is verified | Screenshots |
|---|---|---|
| B1 | Register and login; protected endpoints return 401 without a token; forged identity headers are ignored; wrong password gives a generic error | [07](screenshots/07-register-new-customer-with-password-strength-meter.png) · [30](screenshots/30-b1-and-b7-authentication-and-data-isolation-enforced-by-the-.png) · [31](screenshots/31-sign-in-with-a-wrong-password-generic-error-no-account-enume.png) |
| B2 | Profile, simulated KYC, open accounts with generated 12-digit numbers and zero balance | [08](screenshots/08-onboarding-step-1-customer-profile.png) · [09](screenshots/09-onboarding-step-2-simulated-e-kyc-only-last-4-digits-stored.png) · [10](screenshots/10-onboarding-step-3-open-first-account.png) · [11](screenshots/11-onboarding-complete-account-number-generated.png) · [12](screenshots/12-dashboard-new-account-with-zero-balance.png) · [18](screenshots/18-open-another-account-current.png) · [19](screenshots/19-accounts-list.png) · [25](screenshots/25-account-detail.png) · [32](screenshots/32-profile-and-kyc-status.png) |
| B3 | Deposit and withdraw with review step; overdraw rejected with a clear message | [13](screenshots/13-deposit-form.png) · [14](screenshots/14-deposit-review-before-confirming.png) · [15](screenshots/15-deposit-successful-balance-updated.png) · [16](screenshots/16-withdrawal-successful.png) · [17](screenshots/17-overdraw-rejected-with-a-clear-message.png) |
| B4 | Transfer: recipient verified with masked name, review, receipt. Same `requestId` sent 3× (2 concurrently) → one debit | [20](screenshots/20-transfer-recipient-verified-with-masked-name.png) · [21](screenshots/21-transfer-review-before-sending-unique-request-id.png) · [22](screenshots/22-transfer-receipt.png) · [23](screenshots/23-b4-same-requestid-sent-3-times-2-concurrently-money-moves-on.png) |
| B5 | Statement newest first with running balance, date filter, CSV export | [26](screenshots/26-statement-newest-first-with-running-balance.png) · [27](screenshots/27-statement-date-filter-and-csv-export-dominex-statement-8880-.png) |
| B6 | Notification created asynchronously from RabbitMQ events (outbox → exchange `bank.events` → consumer) | [04](screenshots/04-rabbitmq-topic-exchange-bank-events-with-bindings.png) · [05](screenshots/05-rabbitmq-notification-queues-and-dead-letter-queue.png) · [28](screenshots/28-notifications-recorded-asynchronously-rabbitmq-consumer.png) |
| B7 | Customer A cannot see customer B's account, statement or transfer from it; `/internal` routes hidden; documents admin-only | [29](screenshots/29-customer-a-opens-customer-b-s-account-access-denied.png) · [30](screenshots/30-b1-and-b7-authentication-and-data-isolation-enforced-by-the-.png) |

## Clean-clone test log (item 2)

```
git clone <repo> clean-clone            → HEAD e4a500b, .env not tracked
cp <configured .env> .env               → README step 2
docker compose up -d --build            → exit 0 in 138 s, 17/17 containers healthy
node scripts/smoke-test.js              → ALL PASSED — 20/20 checks
                                          (H1 H2 B1 B2 B3 B4 B5 B6 B7 G1 G2 G3 G4 G5 R1 R2 R3 R4 T1 A1;
                                           R2: 51 chunks, second run 6 unchanged, 0 new)
npm --prefix services/ai-assistant-service test   → 23 tests, 23 pass, 0 fail
docker compose down -v --rmi local      → clone removed
```

## Secret scan output (item 12)

```
$ node scripts/check-secrets.js
1. .env handling
  ok   .env is git-ignored
  ok   .env is not tracked
  ok   .env never committed
  ok   .env.example (placeholders) is tracked
2. Tracked files: secret patterns and the 5 real values from local .env
  ok   204 tracked text files scanned
3. Git history: every blob ever committed
  ok   10 commits, 286 historical file versions: no secret values or patterns

No secrets in the repository.
```

## Other features demonstrated

AI assistant home [41](screenshots/41-assistant-suggested-questions-privacy-notice.png) · function calling with
ownership check [51](screenshots/51-explain-my-transactions-function-calling-with-ownership-chec.png) · admin
customer directory [54](screenshots/54-admin-customer-directory-with-kyc-status.png) · overview dashboard
[24](screenshots/24-dashboard-balances-quick-actions-recent-activity-trend.png) · dark mode
[57](screenshots/57-dark-mode-dashboard.png) · mobile [58](screenshots/58-mobile-dashboard-with-bottom-navigation.png) ·
[59](screenshots/59-mobile-move-money.png) · [60](screenshots/60-mobile-assistant.png).
