import { CheckCircle2 } from 'lucide-react';
import Badge from '../ui/Badge';
import { formatNumber } from '../../lib/format';

export const INGEST_TONE = { indexed: 'success', updated: 'info', unchanged: 'neutral', removed: 'warning', failed: 'danger', skipped: 'neutral' };

export default function IngestResults({ result, force }) {
  const { docs, totals, durationMs } = result;
  const tiles = [
    ['Documents', totals.documents],
    ['Indexed', totals.indexed],
    ['Updated', totals.updated],
    ['Unchanged', totals.unchanged],
    ['Removed', totals.removed],
    ['Failed', totals.failed],
    ['Chunks', totals.chunks],
  ];
  return (
    <div className="animate-slide-up">
      <div className="mb-4 flex items-center gap-2 text-sm">
        <CheckCircle2 className="h-4 w-4 text-brand-600" aria-hidden />
        <span className="font-medium text-ink-900 dark:text-white">{force ? 'Force re-ingest' : 'Ingestion'} complete</span>
        {durationMs != null && <span className="text-ink-400">· {formatNumber(durationMs)} ms</span>}
      </div>
      <dl className="mb-4 grid grid-cols-3 gap-2 sm:grid-cols-7">
        {tiles.map(([k, v]) => (
          <div key={k} className="rounded-xl bg-ink-50 px-3 py-2 dark:bg-ink-850">
            <dt className="text-[11px] text-ink-500 dark:text-ink-400">{k}</dt>
            <dd className={`text-lg font-semibold tabular-nums ${k === 'Failed' && Number(v) > 0 ? 'text-red-600' : 'text-ink-900 dark:text-white'}`}>{formatNumber(v)}</dd>
          </div>
        ))}
      </dl>
      {docs.length > 0 && (
        <div className="relative overflow-x-auto rounded-xl border border-ink-900/[0.07] dark:border-white/[0.08]">
          <table className="w-full text-sm">
            <thead className="bg-ink-50/70 text-left text-xs uppercase tracking-wide text-ink-400 dark:bg-ink-850/60">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-medium">Document</th>
                <th scope="col" className="px-4 py-2.5 font-medium">Status</th>
                <th scope="col" className="px-4 py-2.5 text-right font-medium">Chunks</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-900/[0.06] dark:divide-white/[0.06]">
              {docs.map((d, i) => (
                <tr key={`${d.name}-${i}`}>
                  <td className="px-4 py-2.5">
                    <p className="font-medium text-ink-900 dark:text-white">{d.name}</p>
                    {d.error && <p className="text-xs text-red-600 dark:text-red-400">{String(d.error)}</p>}
                  </td>
                  <td className="px-4 py-2.5">
                    <Badge tone={INGEST_TONE[d.status] || 'neutral'} dot>
                      {d.status}
                    </Badge>
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums text-ink-700 dark:text-ink-200">{d.chunks != null ? formatNumber(d.chunks) : '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
