import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Auth, setUnauthorizedHandler } from '../lib/api';
import { KEYS, local, session } from '../lib/storage';

const AuthContext = createContext(null);

function expiryFrom(expiresIn) {
  if (typeof expiresIn === 'number') return Date.now() + expiresIn * 1000;
  const m = /^(\d+)\s*([smhd])$/.exec(String(expiresIn || ''));
  if (!m) return null;
  const mult = { s: 1, m: 60, h: 3600, d: 86400 }[m[2]];
  return Date.now() + Number(m[1]) * mult * 1000;
}

function loadSession() {
  const token = local.get(KEYS.token);
  const user = local.get(KEYS.user);
  const exp = local.get(KEYS.expiresAt);
  if (!token || !user) return { token: null, user: null };
  if (exp && Date.now() > exp) return { token: null, user: null, expired: true };
  return { token, user };
}

export function AuthProvider({ children }) {
  const navigate = useNavigate();
  const [state, setState] = useState(loadSession);

  const clear = useCallback(() => {
    local.remove(KEYS.token);
    local.remove(KEYS.user);
    local.remove(KEYS.expiresAt);
    try {
      Object.keys(sessionStorage)
        .filter((k) => k.startsWith('kestrel.'))
        .forEach((k) => session.remove(k));
    } catch {
      /* ignore */
    }
    setState({ token: null, user: null });
  }, []);

  const persist = useCallback(({ token, user, expiresIn }) => {
    local.set(KEYS.token, token);
    local.set(KEYS.user, user);
    local.set(KEYS.expiresAt, expiryFrom(expiresIn));
    setState({ token, user });
  }, []);

  // Any 401 from an authenticated call: drop the session and go to sign-in.
  useEffect(() => {
    setUnauthorizedHandler(() => {
      clear();
      navigate('/signin', { replace: true, state: { expired: true } });
    });
    return () => setUnauthorizedHandler(null);
  }, [clear, navigate]);

  // Expired token found on load.
  useEffect(() => {
    if (state.expired) clear();
  }, [state.expired, clear]);

  // Refresh the cached user in the background.
  useEffect(() => {
    if (!state.token) return;
    Auth.me()
      .then((res) => {
        const user = res?.user || res;
        if (user?.id) {
          local.set(KEYS.user, user);
          setState((s) => ({ ...s, user }));
        }
      })
      .catch(() => {});
  }, [state.token]);

  const login = useCallback(async (email, password) => persist(await Auth.login({ email, password })), [persist]);
  const register = useCallback(
    async (fullName, email, password) => persist(await Auth.register({ fullName, email, password })),
    [persist]
  );
  const logout = useCallback(() => {
    clear();
    navigate('/signin', { replace: true });
  }, [clear, navigate]);

  const value = useMemo(
    () => ({
      token: state.token,
      user: state.user,
      isAuthenticated: !!state.token,
      isAdmin: state.user?.role === 'ADMIN',
      login,
      register,
      logout,
    }),
    [state, login, register, logout]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export const useAuth = () => useContext(AuthContext);
