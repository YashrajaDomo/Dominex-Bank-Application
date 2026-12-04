import { AlertTriangle, RefreshCw } from 'lucide-react';
import Button from './Button';

export default function ErrorState({ error, onRetry, title = "We couldn't load this", compact = false }) {
  return (
    <div className={`flex flex-col items-center justify-center px-4 text-center ${compact ? 'py-8' : 'py-14'}`} role="alert">
      <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-red-50 text-red-500 ring-1 ring-red-100 dark:bg-red-500/10 dark:ring-red-500/20">
        <AlertTriangle className="h-6 w-6" aria-hidden />
      </span>
      <h3 className="text-sm font-semibold text-ink-900 dark:text-white">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-ink-500 dark:text-ink-400">{error?.message || 'Unexpected error.'}</p>
      {error?.correlationId && <p className="mt-1 font-mono text-[11px] text-ink-400">Ref: {error.correlationId}</p>}
      {onRetry && (
        <Button variant="secondary" size="sm" icon={RefreshCw} className="mt-5" onClick={() => onRetry()}>
          Try again
        </Button>
      )}
    </div>
  );
}
