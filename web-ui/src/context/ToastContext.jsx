import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import { CheckCircle2, AlertTriangle, Info, X, XCircle } from 'lucide-react';

const ToastContext = createContext(null);

const STYLES = {
  success: { icon: CheckCircle2, ring: 'text-brand-600 dark:text-brand-400' },
  error: { icon: XCircle, ring: 'text-red-600 dark:text-red-400' },
  warning: { icon: AlertTriangle, ring: 'text-amber-600 dark:text-amber-400' },
  info: { icon: Info, ring: 'text-sky-600 dark:text-sky-400' },
};

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const seq = useRef(0);

  const dismiss = useCallback((id) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);

  const push = useCallback(
    (toast) => {
      const id = ++seq.current;
      const t = { type: 'info', duration: toast.type === 'error' ? 7000 : 4000, ...toast, id };
      setToasts((ts) => [...ts.slice(-3), t]);
      if (t.duration) setTimeout(() => dismiss(id), t.duration);
      return id;
    },
    [dismiss]
  );

  const api = useMemo(
    () => ({
      push,
      dismiss,
      success: (title, message) => push({ type: 'success', title, message }),
      info: (title, message) => push({ type: 'info', title, message }),
      warning: (title, message) => push({ type: 'warning', title, message }),
      /** Accepts an ApiError (shows .message + .correlationId) or a string. */
      error: (err, title = 'Something went wrong') =>
        push({
          type: 'error',
          title,
          message: typeof err === 'string' ? err : err?.message || 'Unexpected error',
          correlationId: typeof err === 'object' ? err?.correlationId : undefined,
        }),
    }),
    [push, dismiss]
  );

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        aria-atomic="false"
        className="pointer-events-none fixed inset-x-0 bottom-20 z-[100] flex flex-col items-center gap-2 px-4 sm:bottom-6 sm:right-6 sm:left-auto sm:items-end"
      >
        {toasts.map((t) => {
          const S = STYLES[t.type] || STYLES.info;
          const Icon = S.icon;
          return (
            <div
              key={t.id}
              role={t.type === 'error' ? 'alert' : 'status'}
              className="pointer-events-auto relative flex w-full max-w-sm animate-toast-in items-start gap-3 overflow-hidden rounded-2xl border border-ink-900/[0.06] bg-white/95 p-4 shadow-lift backdrop-blur-xl dark:border-white/10 dark:bg-ink-900/95"
            >
              <Icon className={`mt-0.5 h-5 w-5 shrink-0 animate-pop ${S.ring}`} aria-hidden />
              <div className="min-w-0 flex-1">
                {t.title && <p className="text-sm font-semibold text-ink-900 dark:text-white">{t.title}</p>}
                {t.message && <p className="mt-0.5 text-sm text-ink-600 dark:text-ink-300">{t.message}</p>}
                {t.correlationId && (
                  <p className="mt-1.5 truncate font-mono text-[11px] text-ink-400" title={t.correlationId}>
                    Ref: {t.correlationId}
                  </p>
                )}
              </div>
              <button
                onClick={() => dismiss(t.id)}
                className="rounded-lg p-1 text-ink-400 hover:bg-ink-100 hover:text-ink-700 dark:hover:bg-ink-800 dark:hover:text-ink-200"
                aria-label="Dismiss notification"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export const useToast = () => useContext(ToastContext);
