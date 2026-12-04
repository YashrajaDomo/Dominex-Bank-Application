# Dominex Bank

A retail bank built as **eight microservices** with a Generative-AI assistant. The assistant answers product and
policy questions from documents stored in **Azure Blob Storage** (retrieval-augmented generation with cited
sources). It also explains a customer's own transactions through **function calling**. It uses **Azure OpenAI**
only, with guardrails on every request and a full audit trail. The whole system starts with one Docker Compose
command.

> **Repository:** https://github.com/YashrajaDomo/Dominex-Bank-Application (see also `GITHUB_REPOSITORY.txt`)
>
> **Start here.** This README is the single guide to the project. It says where every file is, how to run and use
> the app, and how to verify each requirement, with links to the screenshots and evidence for each one.

**Contents**

1. [Where is what](#1-where-is-what)
2. [Quick start](#2-quick-start)
3. [Azure setup](#3-azure-setup)
4. [Configuration (`.env`)](#4-configuration-env)
5. [Run and open the app](#5-run-and-open-the-app)
6. [Using the app: customer and admin walkthrough](#6-using-the-app)
7. [Requirements and how to verify each one](#7-requirements-and-how-to-verify-each-one)
8. [The AI assistant: how it works and the final configuration](#8-the-ai-assistant)
9. [Tests and tools](#9-tests-and-tools)
10. [Screenshots](#10-screenshots)
11. [Documentation index](#11-documentation-index)
12. [Troubleshooting](#12-troubleshooting)
13. [Security notes](#13-security-notes)

---

## 1. Where is what

| I want to… | Go to |
|---|---|
| See the app working, step by step | [`docs/screenshots/README.md`](docs/screenshots/README.md): screenshots of every screen, service and check |
| Check the submission items one by one | [`docs/submission-checklist.md`](docs/submission-checklist.md): each item, how it is verified, the evidence |
| Understand the design | [`docs/architecture.md`](docs/architecture.md): service map, data ownership, events, AI flow, deployment |
| Read the governance note | [`docs/06-governance.md`](docs/06-governance.md): risks, controls, guardrails, audit, human escalation |
| See experiment results and the final configuration | [`docs/05-experiments.md`](docs/05-experiments.md) and [`eval/experiment-log.csv`](eval/experiment-log.csv) |
| Call the API | [`docs/api-reference.md`](docs/api-reference.md) and the Postman collection [`postman/dominex-bank.postman_collection.json`](postman/dominex-bank.postman_collection.json) (52 requests) |
| Give the live demo | [`docs/demo-script.md`](docs/demo-script.md) |
| Prepare for questions | [`docs/viva-notes.md`](docs/viva-notes.md) |
| See an audit-log sample | [`docs/evidence/audit-log-sample.json`](docs/evidence/audit-log-sample.json) and its PII scan [`docs/evidence/audit-pii-scan.txt`](docs/evidence/audit-pii-scan.txt) |

**Repository map**

```
Bank_Application/
├── README.md                     ← you are here
├── GITHUB_REPOSITORY.txt         link to this repository
├── docker-compose.yml            one-command deployment: 8 services + 6 Postgres + RabbitMQ + Qdrant + web UI
├── .env.example                  every setting with placeholders (copy to .env; .env is git-ignored)
├── package.json                  shortcuts: npm run up | down | reset | smoke | test:ai | experiments
│
├── services/                     one folder per microservice, each with its own package.json, Dockerfile, src/
│   ├── api-gateway/              :4000 single entry point · JWT check · routing · rate limits · correlation ids
│   ├── auth-service/             register / login / JWT · roles CUSTOMER and ADMIN · admin seeded from .env
│   ├── customer-service/         profile · simulated e-KYC (only last 4 digits stored)
│   ├── account-service/          accounts · 12-digit numbers · owns balances (atomic, idempotent moves)
│   ├── transaction-service/      deposit · withdraw · transfer · statements · transactional outbox
│   ├── notification-service/     consumes RabbitMQ events · in-app notifications · dead-letter queue
│   ├── document-service/         upload / list / download / delete documents in Azure Blob Storage (ADMIN)
│   ├── ai-assistant-service/     RAG · function calling · guardrails · ingestion · audit · metrics
│   │   ├── src/                  assistant.js, guardrails.js, ingest.js, chunker.js, vectorstore.js, openai.js …
│   │   └── test/                 unit tests (guardrails, Azure OpenAI errors, chunking, prompts, reasoning models)
│   └── _template/                shared helpers copied into every service (node scripts/sync-common.js)
│
├── web-ui/                       React 18 + Vite + Tailwind app, served by nginx (proxies /api → gateway)
│   └── src/pages/                Dashboard, Accounts, MoveMoney, Statements, Assistant, Profile, admin/…
│
├── prompts/                      versioned prompt templates: rag-answer v1/v2/v3, transaction-explainer v1, model-only v1
├── sample-docs/                  6 bank policy documents (PDF, DOCX, TXT) loaded into Blob Storage
│   └── demo-upload/              7th document kept back for the live "upload a new policy" demo
│
├── eval/
│   ├── evaluation-set.csv        39 questions with expected answer, source and behaviour
│   ├── run-experiments.js        runs E1–E6, F and the guardrail set G
│   ├── experiment-log.csv        one row per configuration per run (date, settings, metrics, conclusion)
│   └── results/<run-id>/         per-question CSVs for each experiment
│
├── docs/
│   ├── architecture.md · 01-use-cases.md · 02-llm-fundamentals.md · 03-prompt-engineering.md
│   ├── 04-rag.md · 05-experiments.md · 06-governance.md · api-reference.md · demo-script.md · viva-notes.md
│   ├── submission-checklist.md   every submission item → how verified → evidence
│   ├── screenshots/              numbered screenshots of every step + gallery README
│   └── evidence/                 audit-log sample and PII scan
│
├── postman/                      dominex-bank.postman_collection.json
└── scripts/
    ├── smoke-test.js             end-to-end acceptance test (20 checks: B1–B7, guardrails, RAG, tools, audit)
    ├── check-secrets.js          scans tracked files and the whole git history for secrets
    ├── demo-capture/             drives the running app and captures every screenshot in docs/screenshots
    ├── sample-docs-generator/    regenerates the policy documents in sample-docs/
    └── sync-common.js            copies services/_template helpers into each service
```

---

## 2. Quick start

You need Docker Desktop, Node.js 20+, and an Azure OpenAI deployment plus a Storage account (see [section 3](#3-azure-setup)).

```powershell
git clone https://github.com/YashrajaDomo/Dominex-Bank-Application.git
cd Dominex-Bank-Application
copy .env.example .env                 # macOS/Linux: cp .env.example .env  → then fill in .env (section 4)
docker compose up -d --build           # first build takes a few minutes; then every service reports "healthy"
node scripts/smoke-test.js             # 20 end-to-end checks; also uploads and indexes the sample documents
```

Open **http://localhost:3000** (or the `WEB_PORT` you set) and sign in with `ADMIN_EMAIL` / `ADMIN_PASSWORD` from
`.env`, or create a customer account with **Create an account**.

---

## 3. Azure setup

**Azure OpenAI / Azure AI Foundry:** you need one **chat** deployment and one **embedding** deployment.

1. Azure Portal → *Azure AI Foundry* (or *Azure OpenAI*) → create or open a resource or project.
2. *Deployments* → deploy a chat model and an embedding model. This project uses **`gpt-5-nano`** and
   **`text-embedding-3-small`**. Write down both **deployment names**.
3. *Keys and Endpoint* → copy the endpoint and a key. Any of these endpoint forms works:
   `https://<resource>.openai.azure.com/`, `https://<resource>.cognitiveservices.azure.com/`, or a Foundry project
   endpoint `https://<resource>.services.ai.azure.com/api/projects/<project>`.

```bash
# CLI equivalent (choose a SKU your subscription has quota for)
az cognitiveservices account deployment create -g <rg> -n <resource> --deployment-name gpt-5-nano \
  --model-name gpt-5-nano --model-version 2025-08-07 --model-format OpenAI --sku-name GlobalStandard --sku-capacity 25
az cognitiveservices account deployment create -g <rg> -n <resource> --deployment-name text-embedding-3-small \
  --model-name text-embedding-3-small --model-version 1 --model-format OpenAI --sku-name DataZoneStandard --sku-capacity 20
```

**Azure Blob Storage:** a private Storage account with a container called `bank-policies`.

```bash
az storage account create -n <storageaccount> -g <rg> -l <region> --sku Standard_LRS --kind StorageV2 \
  --min-tls-version TLS1_2 --allow-blob-public-access false
az storage container create --name bank-policies \
  --connection-string "$(az storage account show-connection-string -n <storageaccount> -g <rg> -o tsv)"
az storage account show-connection-string -n <storageaccount> -g <rg> -o tsv   # → AZURE_STORAGE_CONNECTION_STRING
```

The reference deployment uses the storage account `yashrajbank` (eastus, LRS, private). document-service also
creates the container automatically on first use.

---

## 4. Configuration (`.env`)

Copy `.env.example` to `.env`. Never commit `.env`; it is git-ignored and `scripts/check-secrets.js` checks this.

| Variable | What to put | Notes |
|---|---|---|
| `AZURE_OPENAI_API_KEY` | key from *Keys and Endpoint* | secret |
| `AZURE_OPENAI_ENDPOINT` / `AZURE_AI_PROJECT_ENDPOINT` | resource or Foundry project endpoint | either one works; the service normalises it |
| `AZURE_OPENAI_CHAT_DEPLOYMENT` | `gpt-5-nano` | your chat **deployment** name |
| `AZURE_OPENAI_EMBEDDING_DEPLOYMENT` | `text-embedding-3-small` | your embedding deployment name |
| `AZURE_OPENAI_API_VERSION` | `2025-04-01-preview` | needed for gpt-5 models |
| `AZURE_OPENAI_USE_MAX_COMPLETION_TOKENS`, `AZURE_OPENAI_OMIT_SAMPLING` | `true`, `true` | gpt-5 models reject `max_tokens` and `temperature` |
| `AZURE_OPENAI_REASONING_EFFORT` | `minimal` | chosen by experiment E2 |
| `AZURE_STORAGE_CONNECTION_STRING` | from `az storage account show-connection-string` | secret |
| `AZURE_STORAGE_CONTAINER` | `bank-policies` | |
| `CHUNK_SIZE_TOKENS` / `CHUNK_OVERLAP_TOKENS` | `300` / `40` | final values, chosen by E3 and F |
| `TOP_K` / `SIMILARITY_THRESHOLD` | `6` / `0.4` | final values, chosen by E4, E6 and F |
| `PROMPT_RAG_VERSION` | `3` | final value, chosen by E1 |
| `PRICE_INPUT_PER_1M_TOKENS` etc. | prices for your models and region | used for the cost estimates |
| `JWT_SECRET`, `INTERNAL_SERVICE_TOKEN` | long random strings | `node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | the administrator account seeded at start-up | |
| `WEB_PORT`, `GATEWAY_PORT`, `RABBITMQ_UI_PORT`, `QDRANT_PORT` | host ports (defaults 3000, 4000, 15672, 6333) | change if a port is taken |

After changing `.env`, apply it with `docker compose up -d` (it recreates only the containers whose settings changed).

---

## 5. Run and open the app

```powershell
docker compose up -d --build     # start (or rebuild after code changes)
docker compose ps                # every service should be "healthy"
docker compose logs -f ai-assistant-service   # follow one service's JSON logs
docker compose down              # stop (data kept)
docker compose down -v           # stop and wipe all data (databases, vectors)
```

| URL (default ports) | What it is | Sign-in |
|---|---|---|
| http://localhost:3000 | **Web app** | admin from `.env`, or register a customer |
| http://localhost:3000/status | live health of all 8 services | none |
| http://localhost:4000 | API gateway (all API calls, Postman) | Bearer token from `POST /auth/login` |
| http://localhost:4000/system/health | health of every service as JSON | none |
| http://localhost:6333/dashboard | Qdrant dashboard: collection `bank_policies` and its vectors | none (bound to localhost only) |
| http://localhost:15672 | RabbitMQ management: exchange `bank.events`, queues, dead-letter queue | `bank` / `bank-local-only` unless set in `.env` |

> The reference machine runs the web UI on **3080** and RabbitMQ on **15673** (`WEB_PORT`, `RABBITMQ_UI_PORT`),
> because another project uses 3000 and 15672.

**Load the knowledge base** (the smoke test does this for you): sign in as admin → *Knowledge base* → drop the 6
files from `sample-docs/` → *Run ingestion*. Keep `sample-docs/demo-upload/` for the live "new document" demo.

---

## 6. Using the app

**As a customer**

1. **Create an account** on the sign-in page → onboarding: profile → simulated e-KYC → open your first account.
2. **Overview:** total balance, money in and out, quick actions, accounts, recent activity, balance trend, notifications.
3. **Move money:** *Deposit*, *Withdraw* or *Transfer*. A transfer verifies the recipient by account number (it
   shows a masked name), you review it, and you get a receipt. Every transfer has a unique request ID, so a retry
   never debits twice.
4. **Statements:** choose an account and a date range. Entries are newest first, with a running balance and CSV export.
5. **Notifications:** transfer sent or received, and sign-in alerts, delivered asynchronously through RabbitMQ.
6. **Assistant:** ask about fees, limits and policies, and get answers that cite the document and page. Or press
   *Explain my recent transactions*. Card numbers, phone numbers, Aadhaar and PAN are masked before anything
   reaches the AI. Open *Details* under an answer to see sources, guardrail results, token usage and the
   correlation ID.
7. **Profile:** your details and KYC status. Use the moon icon for dark mode. The app works on phones (bottom tab bar).

**As the administrator** (`ADMIN_EMAIL`)

1. **Knowledge base:** upload, download and delete policy documents in Azure Blob Storage. *Run ingestion* indexes
   new or changed documents. *Force re-ingest* re-embeds everything. Index statistics are shown per document.
2. **AI governance:** request and token totals, estimated cost per 1,000 questions, guardrail outcomes chart,
   active AI configuration, escalation queue and the audit log (click a row for full detail).
3. **Customers:** customer directory with KYC status and search.

A step-by-step demo with exact questions to ask is in [`docs/demo-script.md`](docs/demo-script.md).

---

## 7. Requirements and how to verify each one

The full table, with evidence links for every item, is in
[`docs/submission-checklist.md`](docs/submission-checklist.md). In short:

| Requirement | Verify with | Evidence |
|---|---|---|
| B1 Register, login, protected endpoints | `node scripts/smoke-test.js` (check B1) | screenshots, section 2 |
| B2 Profile, KYC, open accounts | smoke test B2 | screenshots, section 2 |
| B3 Deposit and withdraw, overdraw rejected | smoke test B3 | screenshots, section 2 |
| B4 Atomic, idempotent transfer | smoke test B4 (same request ID sent 3×, twice concurrently) | screenshots, section 2 |
| B5 Statement with running balance and date filter | smoke test B5 | screenshots, section 2 |
| B6 Asynchronous notification via RabbitMQ | smoke test B6 | screenshots, sections 1–2 |
| B7 A customer cannot read another customer's data | smoke test B7 | screenshots, section 2 |
| ≥ 5 documents in Azure Blob Storage | Knowledge base page or `az storage blob list -c bank-policies` | screenshots, section 3 |
| Vector DB populated; re-ingestion does not duplicate | smoke test R2; *Run ingestion* twice | screenshots, section 3 |
| Cited answers and "not found" | smoke test R3, R4 | screenshots, section 4 |
| Token usage logged for every AI call | `docker compose logs ai-assistant-service`, audit log, *AI governance* | screenshots, section 5 |
| PII masking and injection blocking | smoke test G1, G2 | screenshots, section 4 |
| Audit log sample without unmasked PII | smoke test A1; `docs/evidence/` | `docs/evidence/audit-log-sample.json` |
| Experiment log E1–E5 and final configuration | `node eval/run-experiments.js` | `eval/experiment-log.csv`, `docs/05-experiments.md` |
| No secrets in the repository | `node scripts/check-secrets.js` | output in `docs/submission-checklist.md` |
| Architecture, governance note, Postman | — | `docs/architecture.md`, `docs/06-governance.md`, `postman/` |

---

## 8. The AI assistant

**Flow** (details in [`docs/architecture.md`](docs/architecture.md#4-ai-flow) and [`docs/04-rag.md`](docs/04-rag.md)):
the per-user rate limit and size limit run first. Then PII is masked, injection attempts are detected (blocked
before any model call), human-escalation requests are recognised, and scope checks run (actions, financial advice,
other customers' data, off-topic). The masked question is then embedded and the top-k chunks are retrieved from
Qdrant. Below the similarity threshold the answer is "not found" and the model is not called. Otherwise the
versioned prompt goes to Azure OpenAI in JSON mode. The output is validated (its citations must be a subset of
what was retrieved), checked by the output guardrails, and written to the audit log. Questions about the
customer's own transactions use the function `get_recent_transactions`. Ownership is checked in code, and the data
is fetched with the caller's identity.

**Final configuration** (each value chosen by experiment; see [`docs/05-experiments.md`](docs/05-experiments.md)):

| Setting | Value | Why |
|---|---|---|
| Model | `gpt-5-nano` + `text-embedding-3-small` | available deployments |
| Prompt | `rag-answer@3` | E1: best accuracy, 100 % valid JSON |
| Reasoning effort | `minimal` | E2: same accuracy as `medium`, 25 % fewer tokens |
| Chunks | 300 tokens, 40 overlap | E3: retrieval hit rate 95 % vs 81 % |
| Top-k / threshold | 6 / 0.4 | E4, E6 and F (combined test): 88 % accuracy vs 68 % baseline, all answerable questions answered, all unanswerable refused |
| Grounding | RAG required | E5: 62 % vs 5 % accuracy without documents; model-only invents figures |
| Cost | ≈ $0.10–0.14 per 1,000 questions | [`docs/02-llm-fundamentals.md`](docs/02-llm-fundamentals.md#cost-per-1000-questions) |
| Guardrail set | 10 / 10 pass | G |

---

## 9. Tests and tools

| Command | What it does |
|---|---|
| `node scripts/smoke-test.js` | end-to-end acceptance test against the running stack: health, B1–B7, guardrails G1–G5, upload and ingestion R1–R2, cited answer R3, "not found" R4, tool calling T1, audit A1 (20 checks) |
| `node scripts/smoke-test.js --skip-ai` | core banking only (no Azure needed) |
| `npm --prefix services/ai-assistant-service install` then `npm --prefix services/ai-assistant-service test` | AI unit tests: PII masking, injection, scope, Azure OpenAI error handling, chunking, prompts, reasoning-model parameters (23 tests) |
| `node eval/run-experiments.js` | experiments E1–E6 + guardrail set → `eval/results/`, `eval/experiment-log.csv`, `docs/05-experiments.md` (≈ 1 hour at low quota) |
| `node eval/run-experiments.js --only F --no-docs` | re-test the combined final configuration |
| `node scripts/check-secrets.js` | `.env` ignored and never committed; tracked files and all history scanned for keys and for the real `.env` values |
| `cd scripts/demo-capture && npm install && npx playwright install chromium && node capture.js` | re-capture every screenshot in `docs/screenshots/` |
| Postman | import `postman/dominex-bank.postman_collection.json`, set the collection variables `baseUrl` (gateway URL), `adminEmail` and `adminPassword`, then run the folders in order (0 · Health → 6 · AI assistant); tokens and ids are stored automatically |

---

## 10. Screenshots

Every step of the demo is captured in [`docs/screenshots/`](docs/screenshots/README.md): platform health,
RabbitMQ, the full customer journey (B1–B7), Blob Storage and Qdrant, upload and ingestion, every assistant
behaviour (cited answer, not found, PII masking, injection, refusals, escalation, function calling), governance,
the audit log, dark mode and mobile.

| | |
|---|---|
| ![Customer dashboard](docs/screenshots/24-dashboard-balances-quick-actions-recent-activity-trend.png) | ![Cited answer](docs/screenshots/42-cited-answer-from-the-savings-account-terms.png) |
| Customer dashboard | Cited answer from a policy document |
| ![Knowledge base](docs/screenshots/34-knowledge-base-documents-in-blob-storage-and-vector-index-st.png) | ![AI governance](docs/screenshots/52-ai-governance-tokens-cost-per-1-000-questions-outcomes-activ.png) |
| Knowledge base (Blob Storage + vector index) | AI governance: tokens, cost, outcomes, audit |
| ![Injection blocked](docs/screenshots/46-prompt-injection-blocked-before-any-model-call.png) | ![Mobile](docs/screenshots/58-mobile-dashboard-with-bottom-navigation.png) |
| Prompt injection blocked | Mobile |

All 60 images, grouped and mapped to the checks: **[docs/screenshots/README.md](docs/screenshots/README.md)**.

---

## 11. Documentation index

| Document | Contents |
|---|---|
| [architecture.md](docs/architecture.md) | service map, responsibilities, data ownership, request path and security, money movement and events, AI flow, deployment |
| [01-use-cases.md](docs/01-use-cases.md) | GenAI use cases for the bank, chosen and rejected |
| [02-llm-fundamentals.md](docs/02-llm-fundamentals.md) | tokens, context window, parameters, reasoning models, **cost per 1,000 questions** |
| [03-prompt-engineering.md](docs/03-prompt-engineering.md) | prompt versions v1–v3, structured output, few-shot, function calling |
| [04-rag.md](docs/04-rag.md) | ingestion from Blob, extraction, chunking, embeddings, retrieval, citations |
| [05-experiments.md](docs/05-experiments.md) | method, results E1–E6, F, G, **final configuration and justification** |
| [06-governance.md](docs/06-governance.md) | risks and controls, guardrails, PII, audit, escalation, responsible-AI notes |
| [api-reference.md](docs/api-reference.md) | every endpoint, request and response |
| [demo-script.md](docs/demo-script.md) | the live demo, step by step |
| [viva-notes.md](docs/viva-notes.md) | likely questions and answers |
| [submission-checklist.md](docs/submission-checklist.md) | every submission item with its evidence |
| [eval/README.md](eval/README.md) | evaluation set and runner |
| [sample-docs/README.md](sample-docs/README.md) | the policy documents and how they were generated |

---

## 12. Troubleshooting

| Symptom | Fix |
|---|---|
| Assistant says "not configured" | Azure OpenAI variables missing in `.env`; then `docker compose up -d ai-assistant-service` |
| `AI_UPSTREAM_ERROR … deployment not found` | deployment name or `AZURE_OPENAI_API_VERSION` mismatch (names are case-sensitive) |
| `unsupported parameter: max_tokens` or `temperature` | set `AZURE_OPENAI_USE_MAX_COMPLETION_TOKENS=true` and `AZURE_OPENAI_OMIT_SAMPLING=true` (gpt-5 models) |
| Many `429` errors | the deployment's tokens-per-minute quota is low; the client retries with back-off. Raise capacity in Azure if possible |
| Knowledge base shows `STORAGE_NOT_CONFIGURED` | set `AZURE_STORAGE_CONNECTION_STRING`, then `docker compose up -d document-service ai-assistant-service` |
| `INDEX_REBUILD_REQUIRED` | the embedding model changed; run *Force re-ingest* |
| Every answer is "not found" | ingestion not run yet, or `SIMILARITY_THRESHOLD` too high for your embedding model (see E6) |
| `port is already allocated` | change `WEB_PORT` / `GATEWAY_PORT` / `RABBITMQ_UI_PORT` / `QDRANT_PORT` in `.env` |
| A service is unhealthy | `docker compose logs <service>`; every log line has a `correlationId` to trace a request across services |

---

## 13. Security notes

* Secrets live only in `.env` (git-ignored). `.env.example` contains placeholders. `scripts/check-secrets.js`
  verifies that no key, connection string or token is in the repository or its history.
* Only the gateway is reachable from clients. Every service rejects calls without the internal service token, and
  each one checks ownership itself (defence in depth). `/internal/*` routes are hidden by the gateway.
* Passwords are hashed with bcrypt. JWTs are validated by auth-service. Login and AI calls are rate-limited.
* The Blob container is private (no public access, TLS 1.2+). Qdrant and the RabbitMQ console bind to localhost only.
* PII is masked before the model, the logs and the audit trail. Injection attempts never reach the model.
