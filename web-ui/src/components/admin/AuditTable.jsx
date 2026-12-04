import { Fragment, useState } from 'react';
import { ChevronRight } from 'lucide-react';
import Badge from '../ui/Badge';
import CopyButton from '../ui/CopyButton';
import { OUTCOME_TONE } from '../assistant/DetailsPanel';
import { formatDateTime, formatNumber } from '../../lib/format';

export default function AuditTable({ rows }) {
  const [open, setOpen] = useState(null);
  return (
    <div className="relative overflow-x-auto">
      <table className="w-full min-w-[900px] text-sm">
        <thead className="text-left text-xs uppercase tracking-wide text-ink-400">
          <tr>
            <th scope="col" className="w-8 px-3 py-3" />
            <th scope="col" className="px-3 py-3 font-medium">Time</th>
            <th scope="col" className="px-3 py-3 font-medium">User</th>
            <th scope="col" className="px-3 py-3 font-medium">Outcome</th>
            <th scope="col" className="px-3 py-3 font-medium">Masked input</th>
            <th scope="col" className="px-3 py-3 font-medium">Model / prompt</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Tokens</th>
            <th scope="col" className="px-3 py-3 text-right font-medium">Sources</th>
            <th scope="col" className="px-3 py-3 font-medium">Correlation ID</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-900/[0.06] dark:divide-white/[0.06]">
          {rows.map((r) => {
            const expanded = open === r.id;
            return (
              <Fragment key={r.id}>
                <tr className={`cursor-pointer align-top hover:bg-ink-50/60 dark:hover:bg-ink-850/60 ${expanded ? 'bg-ink-50/60 dark:bg-ink-850/60' : ''}`} onClick={() => setOpen(expanded ? null : r.id)}>
                  <td className="px-3 py-3">
                    <button
                      type="button"
                      aria-expanded={expanded}
                      aria-label={expanded ? 'Collapse row' : 'Expand row'}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(expanded ? null : r.id);
                      }}
                      className="rounded p-0.5 text-ink-400 hover:text-ink-700"
                    >
                      <ChevronRight className={`h-4 w-4 transition-transform ${expanded ? 'rotate-90' : ''}`} />
                    </button>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-ink-500 dark:text-ink-400">{formatDateTime(r.time)}</td>
                  <td className="max-w-[160px] truncate px-3 py-3 text-ink-800 dark:text-ink-100" title={String(r.user ?? '')}>{r.user ?? '—'}</td>
                  <td className="px-3 py-3">{r.outcome ? <Badge tone={OUTCOME_TONE[r.outcome] || 'neutral'}>{r.outcome}</Badge> : '—'}</td>
                  <td className="max-w-[260px] px-3 py-3">
                    <p className={`text-ink-700 dark:text-ink-200 ${expanded ? 'whitespace-pre-wrap' : 'truncate'}`}>{r.maskedInput || '—'}</p>
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 font-mono text-[11px] text-ink-500">
                    {r.model || '—'}
                    <br />
                    {r.promptVersion || ''}
                  </td>
                  <td className="px-3 py-3 text-right tabular-nums text-ink-700 dark:text-ink-200">{formatNumber(r.tokens)}</td>
                  <td className="px-3 py-3 text-right tabular-nums text-ink-700 dark:text-ink-200">{r.sourceCount ?? '—'}</td>
                  <td className="px-3 py-3 font-mono text-[11px] text-ink-500">
                    <span className="inline-flex items-center gap-1">
                      {r.correlationId ? `${String(r.correlationId).slice(0, 8)}…` : '—'}
                      {r.correlationId && (
                        <span onClick={(e) => e.stopPropagation()}>
                          <CopyButton text={r.correlationId} label="Copy correlation ID" />
                        </span>
                      )}
                    </span>
                  </td>
                </tr>
                {expanded && (
                  <tr className="bg-ink-50/60 dark:bg-ink-850/60">
                    <td />
                    <td colSpan={8} className="px-3 pb-4">
                      <div className="grid gap-4 md:grid-cols-2">
                        <div>
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Masked input</p>
                          <p className="rounded-lg border border-ink-200 bg-white p-3 font-mono text-xs text-ink-700 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-200">{r.maskedInput || '—'}</p>
                          {r.sources?.length > 0 && (
                            <>
                              <p className="mb-1 mt-3 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Sources</p>
                              <ul className="space-y-1 text-xs text-ink-600 dark:text-ink-300">
                                {r.sources.map((s, i) => (
                                  <li key={i}>
                                    {typeof s === 'string' ? s : `${s.document || s.name} · p.${s.page ?? '?'}${s.score != null ? ` · ${Math.round(s.score * 100)}%` : ''}`}
                                  </li>
                                ))}
                              </ul>
                            </>
                          )}
                        </div>
                        <div>
                          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Full record</p>
                          <pre className="max-h-64 overflow-auto rounded-lg border border-ink-200 bg-white p-3 font-mono text-[11px] text-ink-600 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-300">
                            {JSON.stringify(r.raw, null, 2)}
                          </pre>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
