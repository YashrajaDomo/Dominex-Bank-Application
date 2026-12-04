import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Notifications } from '../lib/api';
import { useInterval } from '../hooks/useAsync';
import { useAuth } from './AuthContext';

const NotificationsContext = createContext(null);
const POLL_MS = 15000;

export function NotificationsProvider({ children }) {
  const { isAuthenticated } = useAuth();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const seen = useRef(new Set());

  const refresh = useCallback(async () => {
    try {
      const list = await Notifications.list();
      const arr = Array.isArray(list) ? list : list?.items || [];
      setItems(arr);
      setError(null);
      arr.forEach((n) => seen.current.add(n.id));
    } catch (e) {
      setError(e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (isAuthenticated) refresh();
    else setItems([]);
  }, [isAuthenticated, refresh]);

  useInterval(refresh, POLL_MS, isAuthenticated);

  const markRead = useCallback(async (id) => {
    setItems((xs) => xs.map((n) => (n.id === id ? { ...n, read: true } : n)));
    try {
      await Notifications.read(id);
    } catch (e) {
      setItems((xs) => xs.map((n) => (n.id === id ? { ...n, read: false } : n)));
      throw e;
    }
  }, []);

  const markAllRead = useCallback(async () => {
    const prev = items;
    setItems((xs) => xs.map((n) => ({ ...n, read: true })));
    try {
      await Notifications.readAll();
    } catch (e) {
      setItems(prev);
      throw e;
    }
  }, [items]);

  const value = useMemo(
    () => ({
      items,
      loading,
      error,
      unread: items.filter((n) => !n.read).length,
      refresh,
      markRead,
      markAllRead,
    }),
    [items, loading, error, refresh, markRead, markAllRead]
  );

  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

export const useNotifications = () => useContext(NotificationsContext);
