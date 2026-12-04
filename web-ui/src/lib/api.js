import { getToken } from './storage';
import { uuid } from './uuid';

const BASE = '/api';

let unauthorizedHandler = null;
/** Registered by the auth context: called whenever an authenticated call returns 401. */
export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

export class ApiError extends Error {
  constructor(message, { code = 'UNKNOWN', status = 0, correlationId = null, details = null } = {}) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.status = status;
    this.correlationId = correlationId;
    this.details = details;
  }
}

const STATUS_CODES = {
  400: 'VALIDATION_ERROR',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  409: 'CONFLICT',
  429: 'RATE_LIMITED',
  503: 'SERVICE_UNAVAILABLE',
  504: 'UPSTREAM_TIMEOUT',
};

const FRIENDLY = {
  502: 'The service is temporarily unreachable. Please try again shortly.',
  503: 'The service is temporarily unavailable. Please try again shortly.',
  504: 'The request timed out. Please try again.',
};

async function parseBody(res) {
  const text = await res.text();
  if (!text) return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

function toApiError(res, data) {
  const env = data && typeof data === 'object' ? data : null;
  const message =
    env?.error?.message ||
    (typeof env?.message === 'string' ? env.message : null) ||
    FRIENDLY[res.status] ||
    res.statusText ||
    `Request failed (${res.status})`;
  return new ApiError(message, {
    code: env?.error?.code || STATUS_CODES[res.status] || `HTTP_${res.status}`,
    status: res.status,
    correlationId: env?.correlationId || res.headers.get('x-correlation-id'),
    details: env?.error?.details ?? null,
  });
}

function buildHeaders({ headers = {}, json = false, auth = true }) {
  const h = { Accept: 'application/json', 'x-correlation-id': uuid(), ...headers };
  if (json) h['Content-Type'] = 'application/json';
  const token = auth ? getToken() : null;
  if (token) h.Authorization = `Bearer ${token}`;
  return { h, hadToken: !!token };
}

/**
 * Core fetch wrapper.
 * - attaches the bearer token, JSON headers and a correlation id
 * - parses the standard error envelope and throws ApiError(.code, .status, .correlationId)
 * - `raw: true` returns the Response (used for downloads / health checks)
 */
export async function request(path, { method = 'GET', body, headers, raw = false, signal, auth = true } = {}) {
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  const json = body !== undefined && !isForm;
  const { h, hadToken } = buildHeaders({ headers, json, auth });

  let res;
  try {
    res = await fetch(BASE + path, {
      method,
      headers: h,
      body: json ? JSON.stringify(body) : body,
      signal,
    });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new ApiError('Unable to reach Kestrel Bank. Check your connection and try again.', {
      code: 'NETWORK_ERROR',
    });
  }

  if (raw && res.ok) return res;

  if (!res.ok) {
    const data = await parseBody(res);
    const err = toApiError(res, data);
    if (res.status === 401 && hadToken && unauthorizedHandler) unauthorizedHandler(err);
    throw err;
  }

  if (res.status === 204) return null;
  return parseBody(res);
}

/** Multipart upload with progress (XHR, since fetch has no upload progress). */
export function upload(path, file, { field = 'file', onProgress } = {}) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', BASE + path);
    const token = getToken();
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`);
    xhr.setRequestHeader('Accept', 'application/json');
    xhr.setRequestHeader('x-correlation-id', uuid());
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
    };
    xhr.onerror = () =>
      reject(new ApiError('Upload failed — unable to reach the server.', { code: 'NETWORK_ERROR' }));
    xhr.onload = () => {
      let data = null;
      try {
        data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
      } catch {
        data = null;
      }
      if (xhr.status >= 200 && xhr.status < 300) return resolve(data);
      const fakeRes = {
        status: xhr.status,
        statusText: xhr.statusText,
        headers: { get: (n) => xhr.getResponseHeader(n) },
      };
      const err = toApiError(fakeRes, data);
      if (xhr.status === 401 && token && unauthorizedHandler) unauthorizedHandler(err);
      reject(err);
    };
    const form = new FormData();
    form.append(field, file);
    xhr.send(form);
  });
}

/** Authenticated download that saves the response as a file. */
export async function download(path, filename) {
  const res = await request(path, { raw: true, headers: { Accept: '*/*' } });
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const api = {
  get: (path, opts) => request(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => request(path, { ...opts, method: 'POST', body }),
  put: (path, body, opts) => request(path, { ...opts, method: 'PUT', body }),
  del: (path, opts) => request(path, { ...opts, method: 'DELETE' }),
};

// ---- Typed endpoint helpers (mirror docs/api-reference.md) ----------------
const q = (params) => {
  const s = new URLSearchParams(
    Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')
  ).toString();
  return s ? `?${s}` : '';
};

export const Auth = {
  login: (body) => request('/auth/login', { method: 'POST', body, auth: false }),
  register: (body) => request('/auth/register', { method: 'POST', body, auth: false }),
  me: () => api.get('/auth/me'),
};

export const Customers = {
  me: () => api.get('/customers/me'),
  create: (body) => api.post('/customers', body),
  update: (body) => api.put('/customers/me', body),
  kyc: (body) => api.post('/customers/me/kyc', body),
  list: () => api.get('/customers'),
};

export const Accounts = {
  list: () => api.get('/accounts'),
  get: (id) => api.get(`/accounts/${encodeURIComponent(id)}`),
  open: (body) => api.post('/accounts', body),
  lookup: (accountNumber) => api.get(`/accounts/lookup${q({ accountNumber })}`),
  statement: (id, from, to) => api.get(`/accounts/${encodeURIComponent(id)}/statement${q({ from, to })}`),
};

export const Transactions = {
  deposit: (body) => api.post('/transactions/deposit', body),
  withdraw: (body) => api.post('/transactions/withdraw', body),
  transfer: (body) => api.post('/transactions/transfer', body),
  recent: (limit = 10) => api.get(`/transactions/recent${q({ limit })}`),
};

export const Notifications = {
  list: () => api.get('/notifications'),
  read: (id) => api.post(`/notifications/${encodeURIComponent(id)}/read`),
  readAll: () => api.post('/notifications/read-all'),
};

export const Documents = {
  list: () => api.get('/documents'),
  upload: (file, onProgress) => upload('/documents', file, { onProgress }),
  download: (name) => download(`/documents/${encodeURIComponent(name)}`, name),
  remove: (name) => api.del(`/documents/${encodeURIComponent(name)}`),
};

export const AI = {
  chat: (body) => api.post('/ai/chat', body),
  explain: (body) => api.post('/ai/explain-transactions', body),
  ingest: (force = false) => api.post('/ai/ingest', { force }),
  ingestStatus: () => api.get('/ai/ingest/status'),
  audit: (limit = 50) => api.get(`/ai/audit${q({ limit })}`),
  metrics: () => api.get('/ai/metrics'),
  escalations: () => api.get('/ai/escalations'),
  config: () => api.get('/ai/config'),
};

/** System health is public and may answer 503 with a useful body, so read it either way. */
export async function getSystemHealth(signal) {
  let res;
  try {
    res = await fetch(`${BASE}/system/health`, { headers: { Accept: 'application/json' }, signal });
  } catch (e) {
    if (e?.name === 'AbortError') throw e;
    throw new ApiError('Unable to reach the API gateway.', { code: 'NETWORK_ERROR' });
  }
  const data = await parseBody(res);
  if (data && typeof data === 'object' && Array.isArray(data.services)) return data;
  throw toApiError(res, data);
}
