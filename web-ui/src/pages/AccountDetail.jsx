import { Link, useParams } from 'react-router-dom';
import { ArrowDownToLine, ArrowLeft, ArrowLeftRight, ArrowUpFromLine, FileText, Inbox } from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Money from '../components/ui/Money';
import Badge from '../components/ui/Badge';
import Skeleton, { SkeletonRows } from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';
import AccountNumber from '../components/ui/AccountNumber';
import EntryRow from '../components/money/EntryRow';
import { AccountIcon } from '../components/money/AccountCard';
import { useAsync } from '../hooks/useAsync';
import { Accounts, Transactions } from '../lib/api';
import { ACCOUNT_TYPE_LABEL, formatDate } from '../lib/format';

export default function AccountDetail() {
  const { id } = useParams();
  const acct = useAsync(() => Accounts.get(id), [id]);
  const recent = useAsync(() => Transactions.recent(50), [id]);
  const a = acct.data;
  const entries = (Array.isArray(recent.data) ? recent.data : []).filter((e) => String(e.accountId) === String(id)).slice(0, 8);

  return (
    <div className="space-y-6">
      <Link to="/accounts" className="inline-flex items-center gap-1.5 text-sm font-medium text-ink-500 hover:text-ink-900 dark:hover:text-white">
        <ArrowLeft className="h-4 w-4" /> All accounts
      </Link>

      {acct.loading ? (
        <Skeleton className="h-56" rounded="rounded-3xl" />
      ) : acct.error ? (
        <Card>
          <ErrorState
            error={acct.error}
            onRetry={acct.reload}
            title={acct.error.status === 404 ? 'Account not found' : acct.error.status === 403 ? 'This account belongs to someone else' : undefined}
          />
        </Card>
      ) : a ? (
        <Card className="overflow-hidden" padded={false}>
          <div className="p-6 sm:p-8">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex items-center gap-4">
                <AccountIcon type={a.type} className="h-12 w-12" />
                <div>
                  <h1 className="font-display text-2xl font-medium text-ink-900 dark:text-white">{a.nickname || `${ACCOUNT_TYPE_LABEL[a.type]} account`}</h1>
                  <AccountNumber value={a.accountNumber} className="text-sm text-ink-500 dark:text-ink-400" />
                </div>
              </div>
              <div className="flex gap-2">
                <Badge tone={a.type === 'CURRENT' ? 'info' : 'success'}>{ACCOUNT_TYPE_LABEL[a.type] || a.type}</Badge>
                <Badge tone={a.status === 'ACTIVE' ? 'success' : 'warning'} dot>
                  {a.status || 'ACTIVE'}
                </Badge>
              </div>
            </div>
            <p className="eyebrow mt-9 text-ink-400 dark:text-ink-500">Available balance</p>
            <Money value={a.balance} className="font-display mt-2 block text-5xl font-medium leading-none text-ink-900 dark:text-white" />
            <dl className="mt-8 grid grid-cols-2 gap-x-4 gap-y-5 border-t border-ink-900/[0.06] pt-6 text-sm sm:grid-cols-4 dark:border-white/[0.06]">
              <div>
                <dt className="eyebrow mb-1 text-ink-400 dark:text-ink-500">Holder</dt>
                <dd className="font-medium text-ink-900 dark:text-white">{a.holderName || '—'}</dd>
              </div>
              <div>
                <dt className="eyebrow mb-1 text-ink-400 dark:text-ink-500">Currency</dt>
                <dd className="font-medium text-ink-900 dark:text-white">{a.currency || 'INR'}</dd>
              </div>
              <div>
                <dt className="eyebrow mb-1 text-ink-400 dark:text-ink-500">Opened</dt>
                <dd className="font-medium text-ink-900 dark:text-white">{formatDate(a.createdAt)}</dd>
              </div>
              <div>
                <dt className="eyebrow mb-1 text-ink-400 dark:text-ink-500">Type</dt>
                <dd className="font-medium text-ink-900 dark:text-white">{ACCOUNT_TYPE_LABEL[a.type] || a.type}</dd>
              </div>
            </dl>
          </div>
          <div className="flex flex-wrap gap-2 border-t border-ink-900/[0.06] bg-canvas/60 px-6 py-4 sm:px-8 dark:border-white/[0.06] dark:bg-white/[0.02]">
            <Button size="sm" variant="secondary" icon={ArrowDownToLine} to={`/move?tab=deposit&account=${a.id}`}>Deposit</Button>
            <Button size="sm" variant="secondary" icon={ArrowUpFromLine} to={`/move?tab=withdraw&account=${a.id}`}>Withdraw</Button>
            <Button size="sm" variant="secondary" icon={ArrowLeftRight} to={`/move?tab=transfer&account=${a.id}`}>Transfer</Button>
            <Button size="sm" icon={FileText} to={`/statements?account=${a.id}`} className="sm:ml-auto">View statement</Button>
          </div>
        </Card>
      ) : null}

      {!acct.error && (
        <Card>
          <CardHeader title="Recent activity" subtitle="Latest movements on this account" />
          {recent.loading ? (
            <SkeletonRows rows={4} />
          ) : recent.error ? (
            <ErrorState error={recent.error} onRetry={recent.reload} compact />
          ) : entries.length === 0 ? (
            <EmptyState icon={Inbox} title="No recent activity" description="Transactions on this account will appear here." compact />
          ) : (
            <ul className="-my-1 divide-y divide-ink-900/[0.06] dark:divide-white/[0.06]">
              {entries.map((e) => (
                <EntryRow key={e.id} entry={e} showAccount={false} />
              ))}
            </ul>
          )}
        </Card>
      )}
    </div>
  );
}
