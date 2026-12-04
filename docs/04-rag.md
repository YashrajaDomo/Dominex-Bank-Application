# 04 · Retrieval-Augmented Generation over Azure Blob Storage

## Ingestion pipeline (`POST /ai/ingest`, ADMIN)

1. **Upload:** an admin uploads PDF/DOCX/TXT through **document-service** into the Blob container `bank-policies`
   (UI: *Knowledge base* → drag and drop; API: `POST /documents`). Blob metadata records who uploaded it and when.
2. **Read and extract:** ai-assistant-service lists the container and downloads each blob. It extracts text **per
   page**: PDF pages via pdf.js, DOCX explicit page breaks, TXT `=== Page N ===` markers.
3. **Chunk:** token-based chunks (`CHUNK_SIZE_TOKENS`, `CHUNK_OVERLAP_TOKENS`) built on sentence boundaries, with the
   tail of each chunk carried into the next as overlap. Chunks never cross a page, so each has one exact page citation.
4. **Embed:** Azure OpenAI embedding deployment, batches of 16, with token usage logged.
5. **Store:** Qdrant collection `bank_policies` (cosine). Payload: `document_name, blob_name, blob_path, page,
   chunk_id, chunk_index, upload_date, content_hash, token_count, chunk_size, chunk_overlap, text, flagged, ingested_at`.
6. **Re-ingestion without duplicates:** a registry table (`ingested_documents`) stores each blob's SHA-256 and chunk
   settings. Unchanged blobs are **skipped**. Changed blobs have their old points **deleted by `blob_name`** before
   upsert. Point ids are **deterministic** (`hash(collection, blob, chunk_index)`), so a re-run overwrites rather
   than appends. Blobs deleted from storage are purged from the index. The UI and API report
   `indexed / updated / unchanged / removed / failed` per document.

## Query pipeline

5. Embed the (PII-masked) question and search Qdrant for top-k (`TOP_K`). Flagged chunks are excluded.
6. Keep only hits with cosine score ≥ `SIMILARITY_THRESHOLD`, add them to the context up to `MAX_CONTEXT_TOKENS`,
   and label them `[S1] Document: … | Page: …`.
7. Render `rag-answer@N`, call the chat deployment in JSON mode, validate, map `sources` → `{document, page, chunkId, score, snippet}`.
8. **No hit above the threshold → "I could not find this in the bank's documents" without calling the chat model.**
   The model is also allowed to answer `answerable:false`, and an answer with no valid citation is converted to "not found".

## Evidence checklist (for the demo or report)

| Evidence | Where |
|---|---|
| Blob container screenshot | Azure Portal → Storage account → Containers → `bank-policies` (and *Knowledge base* page) |
| Ingestion logs | `docker compose logs ai-assistant-service \| findstr ingest` — `blob ingested` lines with pages and chunks |
| Vector DB collection with chunk count | Qdrant dashboard `http://localhost:6333/dashboard` → `bank_policies`, or *Knowledge base → Vector index*, or `GET /ai/ingest/status` |
| 10 test questions with cited answers + 2 "not found" | `node eval/run-experiments.js --only E1` → `eval/results/<run>/E1.csv`, or ask in the UI |
| Re-ingestion does not duplicate | Run ingestion twice: second run shows `unchanged`, point count identical (smoke test check R2) |
