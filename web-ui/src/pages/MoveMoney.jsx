import { useSearchParams } from 'react-router-dom';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Plus, Wallet } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import Tabs from '../components/ui/Tabs';
import { Card } from '../components/ui/Card';
import Skeleton from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';
import Button from '../components/ui/Button';
import Money from '../components/ui/Money';
import CashFlow from '../components/money/CashFlow';
import TransferFlow from '../components/money/TransferFlow';
import { AccountIcon } from '../components/money/AccountCard';
import { useAsync } from '../hooks/useAsync';
import { Accounts } from '../lib/api';
import { maskAccount } from '../lib/format';

const TABS = [
  { value: 'deposit', label: 'Deposit', icon: ArrowDownToLine },
  { value: 'withdraw', label: 'Withdraw', icon: ArrowUpFromLine },
  { value: 'transfer', label: 'Transfer', icon: ArrowLeftRight },
];

export default function MoveMoney() {
  const [params, setParams] = useSearchParams();
  const tab = TABS.some((t) => t.value === params.get('tab')) ? params.get('tab') : 'transfer';
  const defaultAccountId = params.get('account') || undefined;
  const { data, loading, error, reload } = useAsync(() => Accounts.list(), []);
  const accounts = Array.isArray(data) ? data : [];

  const setTab = (v) => {
    const next = new URLSearchParams(params);
    next.set('tab', v);
    setParams(next, { replace: true });
  };

  return (
    <>
      <PageHeader title="Move money" description="Deposit, withdraw or send money instantly to any Dominex account." />
      <div className="grid gap-6 lg:grid-cols-[1fr_300px]">
        <Card>
          <Tabs tabs={TABS} value={tab} onChange={setTab} label="Payment type" className="mb-6 w-full sm:w-auto" />
          <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
            {loading ? (
              <div className="space-y-4">
                <Skeleton className="h-11" rounded="rounded-xl" />
                <Skeleton className="h-11" rounded="rounded-xl" />
                <Skeleton className="h-11" rounded="rounded-xl" />
              </div>
            ) : error ? (
              <ErrorState error={error} onRetry={reload} compact />
            ) : accounts.length === 0 ? (
              <EmptyState icon={Wallet} title="Open an account first" description="You need an account before you can move money." action={<Button to="/accounts?open=1" icon={Plus}>Open account</Button>} compact />
            ) : tab === 'transfer' ? (
              <TransferFlow key="transfer" accounts={accounts} defaultAccountId={defaultAccountId} onDone={() => reload({ silent: true })} />
            ) : (
              <CashFlow key={tab} kind={tab} accounts={accounts} defaultAccountId={defaultAccountId} onDone={() => reload({ silent: true })} />
            )}
          </div>
        </Card>

        <aside className="space-y-4">
          <Card>
            <h2 className="mb-4 text-[15px] font-semibold tracking-tight text-ink-900 dark:text-white">Your balances</h2>
            {loading ? (
              <Skeleton className="h-20" />
            ) : accounts.length === 0 ? (
              <p className="text-sm text-ink-500">No accounts yet.</p>
            ) : (
              <ul className="space-y-3">
                {accounts.map((a) => (
                  <li key={a.id} className="flex items-center gap-3">
                    <AccountIcon type={a.type} className="h-9 w-9" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink-900 dark:text-white">{a.nickname || a.type}</p>
                      <p className="font-mono text-xs text-ink-500">{maskAccount(a.accountNumber)}</p>
                    </div>
                    <Money value={a.balance} className="text-sm font-semibold text-ink-900 dark:text-white" />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <div className="surface-hero grain relative overflow-hidden rounded-2xl p-5 text-ink-200 shadow-soft ring-1 ring-white/10 sm:p-6">
            <p className="eyebrow text-gold-300">Safe by design</p>
            <p className="mt-2 text-[13px] leading-relaxed text-ink-300">
              Every transfer carries a unique request ID. If your connection drops and you retry, we recognise it and never debit you twice.
            </p>
          </div>
        </aside>
      </div>
    </>
  );
}
