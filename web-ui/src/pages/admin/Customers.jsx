import { useMemo, useState } from 'react';
import { Search, Users } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import { Card } from '../../components/ui/Card';
import Badge, { KYC_TONE } from '../../components/ui/Badge';
import { SkeletonRows } from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import { useAsync } from '../../hooks/useAsync';
import { Customers as CustomersApi } from '../../lib/api';
import { formatDate, initials } from '../../lib/format';

export default function Customers() {
  const { data, loading, error, reload } = useAsync(() => CustomersApi.list(), []);
  const [q, setQ] = useState('');
  const [kyc, setKyc] = useState('ALL');
  const all = Array.isArray(data) ? data : data?.items || [];
  const rows = useMemo(() => {
    const s = q.trim().toLowerCase();
    return all.filter(
      (c) =>
        (kyc === 'ALL' || c.kycStatus === kyc) &&
        (!s || [c.fullName, c.email, c.phone, c.city].some((v) => String(v || '').toLowerCase().includes(s)))
    );
  }, [all, q, kyc]);
  const counts = all.reduce((a, c) => ({ ...a, [c.kycStatus]: (a[c.kycStatus] || 0) + 1 }), {});

  return (
    <>
      <PageHeader eyebrow="Administration" title="Customers" description={`${all.length} customer profile${all.length === 1 ? '' : 's'}`} />
      <Card padded={false}>
        <div className="flex flex-col gap-3 border-b border-ink-900/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.08]">
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by KYC status">
            {['ALL', 'VERIFIED', 'PENDING', 'REJECTED'].map((k) => (
              <button
                key={k}
                onClick={() => setKyc(k)}
                aria-pressed={kyc === k}
                className={`rounded-full px-3 py-1 text-xs font-medium ${kyc === k ? 'bg-ink-900 text-white dark:bg-white dark:text-ink-900' : 'bg-ink-100 text-ink-600 hover:bg-ink-200 dark:bg-ink-800 dark:text-ink-300'}`}
              >
                {k === 'ALL' ? `All (${all.length})` : `${k.charAt(0)}${k.slice(1).toLowerCase()} (${counts[k] || 0})`}
              </button>
            ))}
          </div>
          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
            <input
              type="search"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search name, email, city"
              aria-label="Search customers"
              className="h-9 w-full rounded-lg border border-ink-200 bg-white pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 dark:border-ink-700 dark:bg-ink-900"
            />
          </div>
        </div>
        {loading ? (
          <div className="p-6"><SkeletonRows rows={6} /></div>
        ) : error ? (
          <ErrorState error={error} onRetry={reload} />
        ) : rows.length === 0 ? (
          <EmptyState icon={Users} title={all.length ? 'No matching customers' : 'No customers yet'} description={all.length ? 'Try a different search or filter.' : 'Customer profiles appear after onboarding.'} />
        ) : (
          <div className="relative overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="text-left text-xs uppercase tracking-wide text-ink-400">
                <tr>
                  <th scope="col" className="px-5 py-3 font-medium">Customer</th>
                  <th scope="col" className="px-5 py-3 font-medium">Phone</th>
                  <th scope="col" className="px-5 py-3 font-medium">City</th>
                  <th scope="col" className="px-5 py-3 font-medium">KYC</th>
                  <th scope="col" className="px-5 py-3 font-medium">Document</th>
                  <th scope="col" className="px-5 py-3 font-medium">Joined</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-ink-900/[0.06] dark:divide-white/[0.06]">
                {rows.map((c) => (
                  <tr key={c.id} className="hover:bg-ink-50/60 dark:hover:bg-ink-850/60">
                    <td className="px-5 py-3">
                      <div className="flex items-center gap-3">
                        <span className="flex h-9 w-9 items-center justify-center rounded-full bg-ink-100 text-xs font-semibold text-ink-600 dark:bg-ink-800 dark:text-ink-300">{initials(c.fullName)}</span>
                        <div className="min-w-0">
                          <p className="font-medium text-ink-900 dark:text-white">{c.fullName}</p>
                          <p className="text-xs text-ink-500">{c.email}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3 tabular-nums text-ink-600 dark:text-ink-300">{c.phone || '—'}</td>
                    <td className="px-5 py-3 text-ink-600 dark:text-ink-300">{c.city || '—'}</td>
                    <td className="px-5 py-3"><Badge tone={KYC_TONE[c.kycStatus] || 'neutral'} dot>{c.kycStatus || '—'}</Badge></td>
                    <td className="px-5 py-3 font-mono text-xs text-ink-500">{c.kycDocumentType ? `${c.kycDocumentType} ••${c.kycDocumentLast4 || ''}` : '—'}</td>
                    <td className="px-5 py-3 text-ink-500 dark:text-ink-400">{formatDate(c.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </>
  );
}
