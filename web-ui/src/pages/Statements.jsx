import { useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Download, FileText, Plus, Search, Wallet } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import { Card } from '../components/ui/Card';
import { Input, Select } from '../components/ui/Field';
import Button from '../components/ui/Button';
import Money from '../components/ui/Money';
import Skeleton from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';
import { EntryIcon, entryTitle } from '../components/money/EntryRow';
import { useAsync } from '../hooks/useAsync';
import { Accounts } from '../lib/api';
import { useToast } from '../context/ToastContext';
import { ENTRY_LABEL, accountLabel, daysAgo, formatDateTime, maskAccount, toISODate } from '../lib/format';
import { downloadText, toCSV } from '../lib/csv';

const PRESETS = [
  { key: '7d', label: '7 days', range: () => [toISODate(daysAgo(6)), toISODate(new Date())] },
  { key: '30d', label: '30 days', range: () => [toISODate(daysAgo(29)), toISODate(new Date())] },
  {
    key: 'month',
    label: 'This month',
    range: () => {
      const n = new Date();
      return [toISODate(new Date(n.getFullYear(), n.getMonth(), 1)), toISODate(n)];
    },
  },
];

function Summary({ label, value, tone }) {
  return (
    <div className="rounded-2xl border border-ink-900/[0.07] bg-white p-4 shadow-soft dark:border-white/[0.08] dark:bg-ink-900">
      <p className="text-xs text-ink-500 dark:text-ink-400">{label}</p>
      <Money value={value} className={`mt-1 block text-lg font-semibold ${tone || 'text-ink-900 dark:text-white'}`} />
    </div>
  );
}

export default function Statements() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const accounts = useAsync(() => Accounts.list(), []);
  const list = Array.isArray(accounts.data) ? accounts.data : [];
  const [accountId, setAccountId] = useState(params.get('account') || '');
  const [preset, setPreset] = useState('30d');
  const [[from, to], setRange] = useState(PRESETS[1].range());
  const [filter, setFilter] = useState('');

  useEffect(() => {
    if (!accountId && list[0]) setAccountId(String(list[0].id));
  }, [list, accountId]);

  useEffect(() => {
    if (accountId && params.get('account') !== String(accountId)) setParams({ account: accountId }, { replace: true });
  }, [accountId]); // eslint-disable-line react-hooks/exhaustive-deps

  const rangeError = from && to && from > to ? '“From” must be on or before “To”' : null;
  const stmt = useAsync(
    () => (accountId && !rangeError ? Accounts.statement(accountId, from, to) : Promise.resolve(null)),
    [accountId, from, to, rangeError]
  );
  const data = stmt.data;
  const entries = useMemo(() => {
    const e = Array.isArray(data?.entries) ? [...data.entries] : [];
    e.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
    const q = filter.trim().toLowerCase();
    return q ? e.filter((x) => [x.description, x.reference, x.type, x.counterpartyAccountNumber].some((v) => String(v || '').toLowerCase().includes(q))) : e;
  }, [data, filter]);

  const totals = useMemo(() => {
    let cr = 0;
    let dr = 0;
    (data?.entries || []).forEach((e) => (e.direction === 'DEBIT' ? (dr += Number(e.amount) || 0) : (cr += Number(e.amount) || 0)));
    return { cr, dr };
  }, [data]);

  const account = list.find((a) => String(a.id) === String(accountId)) || data?.account;

  const exportCsv = () => {
    const rows = entries.map((e) => [
      e.createdAt,
      entryTitle(e),
      ENTRY_LABEL[e.type] || e.type,
      e.reference || '',
      e.counterpartyAccountNumber || '',
      e.direction === 'DEBIT' ? Number(e.amount).toFixed(2) : '',
      e.direction === 'CREDIT' ? Number(e.amount).toFixed(2) : '',
      Number(e.balanceAfter).toFixed(2),
    ]);
    const csv = toCSV(['Date', 'Description', 'Type', 'Reference', 'Counterparty', 'Debit (INR)', 'Credit (INR)', 'Balance (INR)'], rows);
    downloadText(`dominex-statement-${account?.accountNumber?.slice(-4) || 'account'}-${from}-to-${to}.csv`, csv);
    toast.success('Statement exported', `${rows.length} transactions saved as CSV.`);
  };

  const applyPreset = (p) => {
    setPreset(p.key);
    setRange(p.range());
  };

  if (accounts.loading) return <Skeleton className="h-96" rounded="rounded-2xl" />;
  if (accounts.error) return <Card><ErrorState error={accounts.error} onRetry={accounts.reload} /></Card>;
  if (list.length === 0)
    return (
      <>
        <PageHeader title="Statements" />
        <Card>
          <EmptyState icon={Wallet} title="No accounts yet" description="Open an account to start building your statement history." action={<Button to="/accounts?open=1" icon={Plus}>Open account</Button>} />
        </Card>
      </>
    );

  return (
    <>
      <PageHeader
        title="Statements"
        description={account ? accountLabel(account) : 'Account statements'}
        actions={
          <Button variant="secondary" icon={Download} onClick={exportCsv} disabled={!entries.length}>
            Export CSV
          </Button>
        }
      />

      <Card className="mb-6">
        <div className="grid gap-4 md:grid-cols-[1.3fr_1fr_1fr] md:items-end">
          <Select label="Account" value={accountId} onChange={(e) => setAccountId(e.target.value)}>
            {list.map((a) => (
              <option key={a.id} value={a.id}>
                {accountLabel(a)}
              </option>
            ))}
          </Select>
          <Input label="From" type="date" value={from} max={to} onChange={(e) => { setPreset(null); setRange([e.target.value, to]); }} error={rangeError || undefined} />
          <Input label="To" type="date" value={to} min={from} max={toISODate(new Date())} onChange={(e) => { setPreset(null); setRange([from, e.target.value]); }} />
        </div>
        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="text-xs font-medium text-ink-500">Quick range:</span>
          {PRESETS.map((p) => (
            <button
              key={p.key}
              onClick={() => applyPreset(p)}
              aria-pressed={preset === p.key}
              className={`rounded-full px-3 py-1 text-xs font-medium transition-colors ${
                preset === p.key ? 'bg-ink-900 text-white dark:bg-white dark:text-ink-900' : 'bg-ink-100 text-ink-600 hover:bg-ink-200 dark:bg-ink-800 dark:text-ink-300'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </Card>

      {stmt.loading ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-20" rounded="rounded-2xl" />)}
          </div>
          <Skeleton className="h-72" rounded="rounded-2xl" />
        </div>
      ) : stmt.error ? (
        <Card><ErrorState error={stmt.error} onRetry={stmt.reload} /></Card>
      ) : data ? (
        <>
          <div className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4">
            <Summary label="Opening balance" value={data.openingBalance} />
            <Summary label="Money in" value={totals.cr} tone="text-brand-600 dark:text-brand-400" />
            <Summary label="Money out" value={totals.dr} />
            <Summary label="Closing balance" value={data.closingBalance} />
          </div>

          <Card padded={false}>
            <div className="flex flex-col gap-3 border-b border-ink-900/[0.07] p-4 sm:flex-row sm:items-center sm:justify-between dark:border-white/[0.08]">
              <p className="text-sm font-medium text-ink-700 dark:text-ink-200">
                {entries.length} transaction{entries.length === 1 ? '' : 's'} <span className="font-normal text-ink-400">· newest first</span>
              </p>
              <div className="relative w-full sm:w-64">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
                <input
                  type="search"
                  value={filter}
                  onChange={(e) => setFilter(e.target.value)}
                  placeholder="Filter description or reference"
                  aria-label="Filter transactions"
                  className="h-9 w-full rounded-lg border border-ink-200 bg-white pl-9 pr-3 text-sm focus:border-brand-500 focus:outline-none focus:ring-4 focus:ring-brand-500/15 dark:border-ink-700 dark:bg-ink-900"
                />
              </div>
            </div>
            {entries.length === 0 ? (
              <EmptyState icon={FileText} title="No transactions in this period" description="Try a wider date range or a different account." compact />
            ) : (
              <div className="relative overflow-x-auto">
                <table className="w-full min-w-[720px] text-sm">
                  <caption className="sr-only">Statement entries</caption>
                  <thead>
                    <tr className="text-left text-xs uppercase tracking-wide text-ink-400">
                      <th scope="col" className="px-4 py-3 font-medium">Date</th>
                      <th scope="col" className="px-4 py-3 font-medium">Description</th>
                      <th scope="col" className="px-4 py-3 font-medium">Reference</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">Debit</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">Credit</th>
                      <th scope="col" className="px-4 py-3 text-right font-medium">Balance</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-ink-900/[0.06] dark:divide-white/[0.06]">
                    {entries.map((e) => (
                      <tr key={e.id} className="hover:bg-ink-50/70 dark:hover:bg-ink-850/60">
                        <td className="whitespace-nowrap px-4 py-3 text-ink-500 dark:text-ink-400">{formatDateTime(e.createdAt)}</td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            <EntryIcon entry={e} />
                            <div className="min-w-0">
                              <p className="truncate font-medium text-ink-900 dark:text-white">{entryTitle(e)}</p>
                              <p className="text-xs text-ink-500">
                                {ENTRY_LABEL[e.type] || e.type}
                                {e.counterpartyAccountNumber ? ` · ${maskAccount(e.counterpartyAccountNumber)}` : ''}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 font-mono text-xs text-ink-500">{e.reference || '—'}</td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {e.direction === 'DEBIT' ? <Money value={e.amount} className="font-medium text-red-600 dark:text-red-400" /> : <span className="text-ink-300">—</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right">
                          {e.direction === 'CREDIT' ? <Money value={e.amount} className="font-medium text-brand-600 dark:text-brand-400" /> : <span className="text-ink-300">—</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-3 text-right font-medium text-ink-900 dark:text-white">
                          <Money value={e.balanceAfter} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}
    </>
  );
}
