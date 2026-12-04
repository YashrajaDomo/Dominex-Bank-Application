'use strict';
const num = (v, d) => (v === undefined || v === '' || Number.isNaN(Number(v)) ? d : Number(v));

// Accepts any of:
//   https://<resource>.openai.azure.com/
//   https://<resource>.cognitiveservices.azure.com/
//   https://<resource>.services.ai.azure.com/api/projects/<project>   (Azure AI Foundry project endpoint)
// and returns the resource base URL that serves the Azure OpenAI data-plane API.
function normalizeEndpoint(raw) {
  if (!raw) return '';
  try {
    const u = new URL(raw.trim());
    return `${u.protocol}//${u.host}`;
  } catch {
    return raw.trim().replace(/\/+$/, '');
  }
}

const config = {
  port: num(process.env.PORT, 4008),
  azure: {
    endpoint: normalizeEndpoint(process.env.AZURE_OPENAI_ENDPOINT || process.env.AZURE_AI_PROJECT_ENDPOINT),
    apiKey: process.env.AZURE_OPENAI_API_KEY || '',
    apiVersion: process.env.AZURE_OPENAI_API_VERSION || '2025-04-01-preview',
    chatDeployment: process.env.AZURE_OPENAI_CHAT_DEPLOYMENT || '',
    embeddingDeployment: process.env.AZURE_OPENAI_EMBEDDING_DEPLOYMENT || '',
    timeoutMs: num(process.env.AZURE_OPENAI_TIMEOUT_MS, 60000),
    // Reasoning models (gpt-5 family, o-series): effort level and a floor for the completion budget,
    // because hidden reasoning tokens are counted inside max_completion_tokens.
    reasoningEffort: process.env.AZURE_OPENAI_REASONING_EFFORT || '',
    minCompletionTokens: num(process.env.AZURE_OPENAI_MIN_COMPLETION_TOKENS, 0),
    maxRetries: num(process.env.AZURE_OPENAI_MAX_RETRIES, 4),
  },
  // USD per 1M tokens. Defaults are placeholders — set them from the Azure OpenAI pricing page for YOUR deployment.
  pricing: {
    inputPer1M: num(process.env.PRICE_INPUT_PER_1M_TOKENS, 0.15),
    outputPer1M: num(process.env.PRICE_OUTPUT_PER_1M_TOKENS, 0.60),
    embeddingPer1M: num(process.env.PRICE_EMBEDDING_PER_1M_TOKENS, 0.02),
  },
  blob: {
    connectionString: process.env.AZURE_STORAGE_CONNECTION_STRING || '',
    container: process.env.AZURE_STORAGE_CONTAINER || 'bank-policies',
  },
  qdrant: {
    url: process.env.QDRANT_URL || 'http://qdrant:6333',
    collection: process.env.QDRANT_COLLECTION || 'bank_policies',
  },
  rag: {
    chunkSizeTokens: num(process.env.CHUNK_SIZE_TOKENS, 600),
    chunkOverlapTokens: num(process.env.CHUNK_OVERLAP_TOKENS, 80),
    topK: num(process.env.TOP_K, 4),
    similarityThreshold: num(process.env.SIMILARITY_THRESHOLD, 0.45),
    maxContextTokens: num(process.env.MAX_CONTEXT_TOKENS, 6000),
  },
  generation: {
    temperature: num(process.env.TEMPERATURE, 0.1),
    topP: num(process.env.TOP_P, 0.9),
    maxOutputTokens: num(process.env.MAX_OUTPUT_TOKENS, 500),
    explainTemperature: num(process.env.EXPLAIN_TEMPERATURE, 0.3),
  },
  limits: {
    maxInputChars: num(process.env.MAX_INPUT_CHARS, 2000),
    rateLimitPerMinute: num(process.env.AI_RATE_LIMIT_PER_MINUTE, 10),
  },
  prompts: {
    dir: process.env.PROMPTS_DIR || '/app/prompts',
    ragVersion: process.env.PROMPT_RAG_VERSION || '3',
    explainVersion: process.env.PROMPT_EXPLAIN_VERSION || '1',
  },
  services: {
    account: process.env.ACCOUNT_URL || 'http://account-service:4003',
    transaction: process.env.TRANSACTION_URL || 'http://transaction-service:4004',
  },
  disclaimer: 'AI-generated response for information only. It is not financial advice — please verify important details with the bank.',
};

config.azure.configured = Boolean(config.azure.endpoint && config.azure.apiKey && config.azure.chatDeployment && config.azure.embeddingDeployment);
config.blob.configured = Boolean(config.blob.connectionString);

module.exports = { config, normalizeEndpoint };
