import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Customers } from '../lib/api';
import { useAuth } from './AuthContext';

const ProfileContext = createContext(null);

/**
 * Holds the customer profile (GET /customers/me).
 * status: 'loading' | 'ready' | 'missing' (404 → onboarding) | 'error' | 'admin'
 */
export function ProfileProvider({ children }) {
  const { isAuthenticated, isAdmin, user } = useAuth();
  const [profile, setProfile] = useState(null);
  const [status, setStatus] = useState('loading');
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    if (!isAuthenticated) return;
    if (isAdmin) {
      setStatus('admin');
      return;
    }
    setStatus((s) => (s === 'ready' ? s : 'loading'));
    try {
      const p = await Customers.me();
      setProfile(p);
      setStatus('ready');
    } catch (e) {
      if (e.status === 404) {
        setProfile(null);
        setStatus('missing');
      } else {
        setError(e);
        setStatus('error');
      }
    }
  }, [isAuthenticated, isAdmin]);

  useEffect(() => {
    setProfile(null);
    setStatus('loading');
    load();
  }, [load, user?.id]);

  const value = useMemo(() => ({ profile, setProfile, status, error, reload: load }), [profile, status, error, load]);
  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>;
}

export const useProfile = () => useContext(ProfileContext);
