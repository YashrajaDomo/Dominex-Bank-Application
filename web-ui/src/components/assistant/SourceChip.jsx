import { useId, useState } from 'react';
import { FileText } from 'lucide-react';

/** Citation chip "Document · p.N" with a popover (hover / focus / tap) showing the snippet. */
export default function SourceChip({ source, index }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const name = String(source.document || 'Document').replace(/\.(pdf|docx|txt)$/i, '');
  const score = typeof source.score === 'number' ? Math.round(source.score * 100) : null;
  return (
    <span className="relative inline-block" onMouseEnter={() => setOpen(true)} onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={() => setOpen((o) => !o)}
        onKeyDown={(e) => e.key === 'Escape' && setOpen(false)}
        aria-describedby={open ? id : undefined}
        aria-expanded={open}
        className="inline-flex max-w-[260px] items-center gap-1.5 rounded-lg border border-ink-200 bg-white px-2 py-1 text-xs font-medium text-ink-700 transition-colors hover:border-brand-400 hover:text-ink-900 dark:border-ink-700 dark:bg-ink-850 dark:text-ink-200"
      >
        <span className="flex h-4 w-4 items-center justify-center rounded bg-ink-100 text-[10px] font-semibold text-ink-500 dark:bg-ink-700 dark:text-ink-300">{index + 1}</span>
        <FileText className="h-3.5 w-3.5 shrink-0 text-ink-400" aria-hidden />
        <span className="truncate">{name}</span>
        {source.page != null && <span className="shrink-0 text-ink-400">· p.{source.page}</span>}
      </button>
      {open && (
        <span
          id={id}
          role="tooltip"
          className="absolute bottom-full left-0 z-30 mb-2 block w-72 animate-fade-in rounded-xl border border-ink-900/[0.07] bg-white p-3 text-left text-xs shadow-lift dark:border-ink-700 dark:bg-ink-900"
        >
          <span className="mb-1 flex items-center justify-between gap-2 font-semibold text-ink-900 dark:text-white">
            <span className="truncate">{source.document}</span>
            {score != null && <span className="shrink-0 rounded bg-brand-50 px-1.5 py-0.5 text-[10px] text-brand-700 dark:bg-brand-500/10 dark:text-brand-300">{score}% match</span>}
          </span>
          {source.page != null && <span className="block text-ink-400">Page {source.page}</span>}
          {source.snippet && <span className="mt-1.5 block leading-relaxed text-ink-600 dark:text-ink-300">“{source.snippet}”</span>}
        </span>
      )}
    </span>
  );
}
