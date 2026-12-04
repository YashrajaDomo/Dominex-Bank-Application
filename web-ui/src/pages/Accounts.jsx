import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Plus, Wallet } from 'lucide-react';
import PageHeader from '../components/ui/PageHeader';
import Button from '../components/ui/Button';
import { Card } from '../components/ui/Card';
import Skeleton from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';
import Money from '../components/ui/Money';
import AccountCard from '../components/money/AccountCard';
import OpenAccountDialog from '../components/money/OpenAccountDialog';
import { useAsync } from '../hooks/useAsync';
import { Accounts as AccountsApi } from '../lib/api';

export default function Accounts() {
  const { data, loading, error, reload, setData } = useAsync(() => AccountsApi.list(), []);
  const [params, setParams] = useSearchParams();
  const [open, setOpen] = useState(params.get('open') === '1');
  const list = Array.isArray(data) ? data : [];
  const total = list.reduce((s, a) => s + (Number(a.balance) || 0), 0);

  useEffect(() => {
    if (params.get('open')) setParams({}, { replace: true });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <PageHeader
        title="Accounts"
        description={list.length ? (
          <>
            {list.length} account{list.length === 1 ? '' : 's'} · <Money value={total} className="font-medium text-ink-700 dark:text-ink-200" /> total
          </>
        ) : 'Your savings and current accounts'}
        actions={
          <Button icon={Plus} onClick={() => setOpen(true)}>
            Open account
          </Button>
        }
      />

      {loading ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Skeleton key={i} className="h-40" rounded="rounded-2xl" />
          ))}
        </div>
      ) : error ? (
        <Card>
          <ErrorState error={error} onRetry={reload} />
        </Card>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={Wallet}
            title="You don't have any accounts yet"
            description="Open a savings account to earn interest, or a current account for everyday business payments."
            action={<Button icon={Plus} onClick={() => setOpen(true)}>Open your first account</Button>}
          />
        </Card>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((a) => (
            <AccountCard key={a.id} account={a} />
          ))}
          <button
            onClick={() => setOpen(true)}
            className="flex min-h-40 flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-ink-200 text-sm font-medium text-ink-500 transition-colors hover:border-brand-400 hover:text-brand-600 dark:border-ink-700 dark:hover:border-brand-500"
          >
            <Plus className="h-5 w-5" aria-hidden /> Open another account
          </button>
        </div>
      )}

      <OpenAccountDialog open={open} onClose={() => setOpen(false)} onOpened={(a) => setData((d) => [...(Array.isArray(d) ? d : []), a])} />
    </>
  );
}
