import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Activity, ArrowLeft, CheckCircle2, RefreshCw, Server, XCircle } from 'lucide-react';
import Logo from '../components/Logo';
import { Card } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Skeleton from '../components/ui/Skeleton';
import ErrorState from '../components/ui/ErrorState';
import { ThemeToggle } from '../components/layout/TopBar';
import { getSystemHealth } from '../lib/api';
import { useInterval } from '../hooks/useAsync';
import { useAuth } from '../context/AuthContext';
import { formatTime } from '../lib/format';

const REFRESH_MS = 10000;
const isHealthy = (s) => ['healthy', 'up', 'ok', 'pass'].includes(String(s || '').toLowerCase());
const pretty = (n) => String(n || '').replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

function Tile({ svc }) {
  const ok = isHealthy(svc.status);
  const latency = Number(svc.latencyMs);
  return (
    <div className={`rounded-2xl border bg-white p-5 shadow-soft transition-colors dark:bg-ink-900 ${ok ? 'border-ink-900/[0.07] dark:border-white/[0.08]' : 'border-red-200 dark:border-red-500/40'}`}>
      <div className="flex items-start justify-between gap-3">
        <span className={`flex h-10 w-10 items-center justify-center rounded-xl ${ok ? 'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300' : 'bg-red-50 text-red-600 dark:bg-red-500/10 dark:text-red-300'}`}>
          <Server className="h-5 w-5" aria-hidden />
        </span>
        <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium ${ok ? 'bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-300' : 'bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-300'}`}>
          <span className="relative flex h-2 w-2">
            {ok && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-400 opacity-60" />}
            <span className={`relative inline-flex h-2 w-2 rounded-full ${ok ? 'bg-brand-500' : 'bg-red-500'}`} />
          </span>
          {ok ? 'Healthy' : pretty(svc.status || 'Unhealthy')}
        </span>
      </div>
      <p className="mt-4 text-sm font-semibold text-ink-900 dark:text-white">{pretty(svc.name)}</p>
      <p className="mt-0.5 font-mono text-xs text-ink-400">{svc.name}</p>
      <div className="mt-4 flex items-center justify-between text-xs">
        <span className="text-ink-500 dark:text-ink-400">Latency</span>
        <span className={`font-medium tabular-nums ${!Number.isFinite(latency) ? 'text-ink-400' : latency > 1000 ? 'text-amber-600' : 'text-ink-900 dark:text-white'}`}>
          {Number.isFinite(latency) ? `${Math.round(latency)} ms` : '—'}
        </span>
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-ink-100 dark:bg-ink-800">
        <div className={`h-full rounded-full ${ok ? 'bg-brand-500' : 'bg-red-500'}`} style={{ width: `${Number.isFinite(latency) ? Math.max(4, Math.min(100, (latency / 1000) * 100)) : ok ? 4 : 100}%` }} />
      </div>
    </div>
  );
}

export default function SystemStatus() {
  const { isAuthenticated } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  const ctrl = useRef(null);

  const load = useCallback(async () => {
    ctrl.current?.abort();
    ctrl.current = new AbortController();
    setRefreshing(true);
    try {
      const d = await getSystemHealth(ctrl.current.signal);
      setData(d);
      setError(null);
      setUpdatedAt(new Date().toISOString());
    } catch (e) {
      if (e?.name !== 'AbortError') setError(e);
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
    return () => ctrl.current?.abort();
  }, [load]);
  useInterval(load, REFRESH_MS);

  const services = Array.isArray(data?.services) ? data.services : [];
  const down = services.filter((s) => !isHealthy(s.status));
  const allOk = services.length > 0 && down.length === 0;

  return (
    <div className="min-h-screen">
      <header className="border-b border-ink-900/[0.07] bg-white/70 backdrop-blur dark:border-white/[0.08] dark:bg-ink-900/60">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-5">
          <Link to="/" aria-label="Dominex Bank home">
            <Logo size="h-8 w-8" />
          </Link>
          <div className="flex items-center gap-1">
            <ThemeToggle />
            <Button variant="ghost" size="sm" icon={ArrowLeft} to={isAuthenticated ? '/' : '/signin'}>
              {isAuthenticated ? 'Back to app' : 'Sign in'}
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-5xl px-5 py-10">
        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-1 flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-600 dark:text-brand-400">
              <Activity className="h-3.5 w-3.5" /> Live
            </p>
            <h1 className="font-display text-[34px] font-medium text-ink-900 dark:text-white">System status</h1>
            <p className="mt-1 text-sm text-ink-500 dark:text-ink-400" aria-live="polite">
              Auto-refreshes every 10 seconds{updatedAt ? ` · last checked ${formatTime(updatedAt)}` : ''}
            </p>
          </div>
          <Button variant="secondary" icon={RefreshCw} onClick={load} loading={refreshing} loadingText="Checking…">
            Refresh
          </Button>
        </div>

        {loading ? (
          <>
            <Skeleton className="mb-6 h-20" rounded="rounded-2xl" />
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-44" rounded="rounded-2xl" />)}
            </div>
          </>
        ) : error && !data ? (
          <Card>
            <ErrorState error={error} onRetry={load} title="Status unavailable" />
          </Card>
        ) : (
          <>
            <div
              className={`mb-6 flex items-center gap-4 rounded-2xl p-5 ${
                allOk ? 'bg-brand-600 text-white' : 'bg-red-600 text-white'
              } shadow-lift`}
              role="status"
            >
              {allOk ? <CheckCircle2 className="h-8 w-8 shrink-0" /> : <XCircle className="h-8 w-8 shrink-0" />}
              <div>
                <p className="text-lg font-semibold">{allOk ? 'All systems operational' : `${down.length} service${down.length === 1 ? '' : 's'} degraded`}</p>
                <p className="text-sm opacity-80">
                  Gateway reports <span className="font-medium">{data?.status || 'unknown'}</span> · {services.length - down.length}/{services.length} services healthy
                </p>
              </div>
            </div>
            {error && <p className="mb-4 text-sm text-amber-600">Latest refresh failed: {error.message}. Showing last known state.</p>}
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {services.map((s) => <Tile key={s.name} svc={s} />)}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
