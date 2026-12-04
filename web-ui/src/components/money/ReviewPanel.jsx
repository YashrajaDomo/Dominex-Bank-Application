import { ShieldCheck } from 'lucide-react';
import Money from '../ui/Money';

export default function ReviewPanel({ heading, amount, rows, note }) {
  return (
    <div className="animate-slide-up">
      <p className="text-center text-sm text-ink-500 dark:text-ink-400">{heading}</p>
      <Money value={amount} className="mt-1 block text-center text-4xl font-semibold tracking-tight text-ink-900 dark:text-white" />
      <dl className="mt-6 divide-y divide-ink-100 rounded-2xl border border-ink-900/[0.07] text-sm dark:divide-ink-800 dark:border-white/[0.08]">
        {rows
          .filter((r) => r.value != null && r.value !== '')
          .map((r) => (
            <div key={r.label} className="flex items-start justify-between gap-4 px-4 py-3">
              <dt className="text-ink-500 dark:text-ink-400">{r.label}</dt>
              <dd className="text-right font-medium text-ink-900 dark:text-white">{r.value}</dd>
            </div>
          ))}
      </dl>
      {note && (
        <p className="mt-4 flex items-start gap-2 text-xs text-ink-500 dark:text-ink-400">
          <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" aria-hidden />
          {note}
        </p>
      )}
    </div>
  );
}
