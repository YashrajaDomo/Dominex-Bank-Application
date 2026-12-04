// Small, safe wrappers around Web Storage.
const KEYS = {
  token: 'dominex.token',
  user: 'dominex.user',
  expiresAt: 'dominex.expiresAt',
  theme: 'dominex.theme',
};

function read(store, key, fallback = null) {
  try {
    const raw = store.getItem(key);
    return raw == null ? fallback : JSON.parse(raw);
  } catch {
    return fallback;
  }
}

function write(store, key, value) {
  try {
    if (value === undefined || value === null) store.removeItem(key);
    else store.setItem(key, JSON.stringify(value));
  } catch {
    /* storage full or unavailable */
  }
}

export const local = {
  get: (k, f) => read(window.localStorage, k, f),
  set: (k, v) => write(window.localStorage, k, v),
  remove: (k) => write(window.localStorage, k, null),
};

export const session = {
  get: (k, f) => read(window.sessionStorage, k, f),
  set: (k, v) => write(window.sessionStorage, k, v),
  remove: (k) => write(window.sessionStorage, k, null),
};

export function getToken() {
  return local.get(KEYS.token);
}

export { KEYS };
