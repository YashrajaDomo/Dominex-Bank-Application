# Dominex Bank

A retail bank built as **microservices**, with an AI assistant that answers product and policy questions from
documents in **Azure Blob Storage** (RAG, cited answers) and explains a customer's own transactions through
**function calling**. It uses **Azure OpenAI** only, guardrails throughout, and a full audit trail. Everything runs
locally with one Docker Compose command.

| | |
|---|---|
| Web app | React + Tailwind (sign-in, onboarding, dashboard, accounts, move money, statements, notifications, assistant, admin knowledge base and AI governance, system status) |
| Services | api-gateway · auth · customer · account · transaction · notification · document · ai-assistant (Node.js 20 / Express) |
| Data | 6 × PostgreSQL (one per service) · Qdrant (vectors) · Azure Blob Storage (documents) |
| Messaging | RabbitMQ topic exchange `bank.events`, transactional outbox |
| AI | Azure OpenAI chat + embedding deployments, versioned prompts in `prompts/` |

## Prerequisites

* Docker Desktop (Compose v2), about 4 GB free RAM
* Node.js 20+ (only for the smoke test, the experiments and the AI unit tests)
* An Azure subscription with:
  * an **Azure OpenAI** (or Azure AI Foundry) resource with one **chat** deployment and one **embedding** deployment
  * a **Storage account** with a Blob container named `bank-policies`

## 1. Azure setup

**Azure OpenAI / Foundry deployments**

1. Azure Portal → *Azure AI Foundry* (or *Azure OpenAI*) → create or open a resource or project.
2. *Deployments* → deploy a chat model (e.g. `gpt-4o-mini` or `gpt-4.1-mini`) and an embedding model
   (e.g. `text-embedding-3-small`). Note both **deployment names**.
3. *Keys and Endpoint* → copy the endpoint and a key. Either form of endpoint works:
   `https://<resource>.openai.azure.com/`, `https://<resource>.cognitiveservices.azure.com/` or a Foundry project
   endpoint `https://<resource>.services.ai.azure.com/api/projects/<project>`.

CLI equivalent:

```bash
az cognitiveservices account deployment create -g <rg> -n <resource> --deployment-name chat \
  --model-name gpt-4o-mini --model-version 2024-07-18 --model-format OpenAI --sku-name GlobalStandard --sku-capacity 50
az cognitiveservices account deployment create -g <rg> -n <resource> --deployment-name embed \
  --model-name text-embedding-3-small --model-version 1 --model-format OpenAI --sku-name Standard --sku-capacity 50
```

**Blob Storage**

```bash
az storage account create -n <storageaccount> -g <rg> -l <region> --sku Standard_LRS --kind StorageV2 --allow-blob-public-access false
az storage container create --name bank-policies --connection-string "$(az storage account show-connection-string -n <storageaccount> -g <rg> -o tsv)"
az storage account show-connection-string -n <storageaccount> -g <rg> -o tsv   # → AZURE_STORAGE_CONNECTION_STRING
```

(document-service also creates the container on first use if it is missing.)

## 2. Configure

```powershell
copy .env.example .env      # macOS/Linux: cp .env.example .env
```

Fill in `.env`:

* `AZURE_OPENAI_ENDPOINT`, `AZURE_OPENAI_API_KEY`, `AZURE_OPENAI_CHAT_DEPLOYMENT`, `AZURE_OPENAI_EMBEDDING_DEPLOYMENT`
  (and `AZURE_OPENAI_API_VERSION` if your resource needs a different one)
* `AZURE_STORAGE_CONNECTION_STRING`
* `JWT_SECRET`, `INTERNAL_SERVICE_TOKEN`: long random strings
  (`node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"`)
* `ADMIN_EMAIL`, `ADMIN_PASSWORD`: the seeded administrator
* `PRICE_*_PER_1M_TOKENS`: current Azure prices for your models (used for cost estimates)
* Host ports (`WEB_PORT`, `GATEWAY_PORT`, …) if 3000, 4000, 6333 or 15672 are already in use

`.env` is git-ignored. Never commit keys.

## 3. Start

```powershell
docker compose up -d --build
docker compose ps            # every service "healthy" (first build takes a few minutes)
```

| URL | What |
|---|---|
| http://localhost:3000 | Web app (sign in as the admin from `.env`, or create a customer) |
| http://localhost:3000/status | Live health of every service |
| http://localhost:4000 | API gateway (Postman: `postman/dominex-bank.postman_collection.json`) |
| http://localhost:6333/dashboard | Qdrant dashboard (vector collections and point counts) |
| http://localhost:15672 | RabbitMQ management (user/pass from `.env`, default `bank` / `bank-local-only`) |

**Load the knowledge base:** sign in as admin → *Knowledge base* → drop the files from `sample-docs/` → *Run ingestion*.
Or run the smoke test, which uploads and ingests them. Keep `sample-docs/demo-upload/` for the live "new document" demo.

Stop with `docker compose down`, or `docker compose down -v` to also wipe the data.

## 4. Test

```powershell
node scripts/smoke-test.js              # end-to-end: B1–B7, guardrails, upload + ingestion, RAG, tool calling, audit
node scripts/smoke-test.js --skip-ai    # core banking only
npm --prefix services/ai-assistant-service install; npm --prefix services/ai-assistant-service test   # unit tests: guardrails, Azure OpenAI error handling, chunking, prompts
node eval/run-experiments.js            # experiments E1–E6 + guardrail set → docs/05-experiments.md, eval/experiment-log.csv
```

## Repository layout

```
docker-compose.yml  .env.example  README.md
services/            one folder per microservice (own package.json, Dockerfile, src/)
  _template/         shared helper source copied into each service (node scripts/sync-common.js)
web-ui/              React + Vite + Tailwind app served by nginx (proxies /api → gateway)
prompts/             versioned prompt templates (rag-answer v1–v3, transaction-explainer v1, model-only v1)
sample-docs/         bank policy documents (PDF/DOCX/TXT) + demo-upload/ + generator in scripts/sample-docs-generator
eval/                evaluation-set.csv, run-experiments.js, experiment-log.csv, results/
docs/                architecture, 01–06 notes, api-reference, demo-script, viva-notes
postman/             API collection
scripts/             smoke-test.js, sync-common.js
```

## Documentation

* [Architecture](docs/architecture.md): services, data ownership, event flow, AI flow, deployment
* [01 Use cases](docs/01-use-cases.md) · [02 LLM fundamentals](docs/02-llm-fundamentals.md) · [03 Prompt engineering](docs/03-prompt-engineering.md) · [04 RAG](docs/04-rag.md) · [05 Experiments](docs/05-experiments.md) · [06 Governance](docs/06-governance.md)
* [API reference](docs/api-reference.md) · [Demo script](docs/demo-script.md) · [Viva notes](docs/viva-notes.md)

## Troubleshooting

| Symptom | Fix |
|---|---|
| Assistant says "not configured" | Azure OpenAI variables missing in `.env`; then `docker compose up -d ai-assistant-service` |
| `AI_UPSTREAM_ERROR … deployment not found` | Deployment name or `AZURE_OPENAI_API_VERSION` mismatch |
| Knowledge base shows `STORAGE_NOT_CONFIGURED` | Set `AZURE_STORAGE_CONNECTION_STRING`, then restart document-service and ai-assistant-service |
| Port already allocated | Change `WEB_PORT` / `GATEWAY_PORT` / `RABBITMQ_UI_PORT` / `QDRANT_PORT` in `.env` |
| Every answer is "not found" | Ingestion not run yet, or `SIMILARITY_THRESHOLD` too high for your embedding model (see E6) |
