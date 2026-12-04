import { CheckCircle2, History } from 'lucide-react';
import Money from '../ui/Money';
import CopyButton from '../ui/CopyButton';

/** Success receipt. `rows` = [{label, value, mono?, copy?}] */
export default function Receipt({ title, amount, rows = [], replayed = false, actions }) {
  return (
    <div className="animate-slide-up text-center">
      <span className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-brand-50 text-brand-600 ring-8 ring-brand-50/50 dark:bg-brand-500/10 dark:ring-brand-500/5">
        <CheckCircle2 className="h-8 w-8" aria-hidden />
      </span>
      <h2 className="mt-5 text-lg font-semibold text-ink-900 dark:text-white" role="status">
        {title}
      </h2>
      <Money value={amount} className="mt-1 block text-4xl font-semibold tracking-tight text-ink-900 dark:text-white" />

      {replayed && (
        <div className="mx-auto mt-5 flex max-w-md items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-left text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">
          <History className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
          <p>
            <span className="font-semibold">Already processed.</span> This request was received before, so we returned the original result. No money was moved twice.
          </p>
        </div>
      )}

      <dl className="mx-auto mt-6 max-w-md divide-y divide-dashed divide-ink-200 rounded-2xl border border-ink-900/[0.07] bg-ink-50/60 px-5 text-left text-sm dark:divide-ink-700 dark:border-white/[0.08] dark:bg-ink-850/60">
        {rows
          .filter((r) => r.value != null && r.value !== '')
          .map((r) => (
            <div key={r.label} className="flex items-center justify-between gap-4 py-3">
              <dt className="text-ink-500 dark:text-ink-400">{r.label}</dt>
              <dd className={`flex min-w-0 items-center gap-1 text-right font-medium text-ink-900 dark:text-white ${r.mono ? 'font-mono text-xs' : ''}`}>
                <span className="truncate">{r.value}</span>
                {r.copy && <CopyButton text={String(r.copy)} label={`Copy ${r.label}`} />}
              </dd>
            </div>
          ))}
      </dl>
      {actions && <div className="mt-6 flex flex-col-reverse justify-center gap-2 sm:flex-row">{actions}</div>}
    </div>
  );
}
