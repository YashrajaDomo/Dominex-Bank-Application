import { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { ArrowDownToLine, ArrowLeftRight, ArrowUpFromLine, Bell, ChevronRight, Inbox, Plus, ShieldCheck, Sparkles, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { Card, CardHeader } from '../components/ui/Card';
import Button from '../components/ui/Button';
import Money from '../components/ui/Money';
import Skeleton, { SkeletonRows } from '../components/ui/Skeleton';
import EmptyState from '../components/ui/EmptyState';
import ErrorState from '../components/ui/ErrorState';
import Badge, { KYC_TONE } from '../components/ui/Badge';
import AccountCard from '../components/money/AccountCard';
import EntryRow from '../components/money/EntryRow';
import BalanceChart from '../components/money/BalanceChart';
import { useAsync } from '../hooks/useAsync';
import { Accounts, Transactions } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useProfile } from '../context/ProfileContext';
import { useNotifications } from '../context/NotificationsContext';
import { formatINR, greeting, signedAmount, timeAgo } from '../lib/format';
import { useCountUp } from '../hooks/useCountUp';

const ACTIONS = [
  { to: '/move?tab=deposit', label: 'Deposit', icon: ArrowDownToLine },
  { to: '/move?tab=withdraw', label: 'Withdraw', icon: ArrowUpFromLine },
  { to: '/move?tab=transfer', label: 'Transfer', icon: ArrowLeftRight },
  { to: '/assistant', label: 'Ask Assistant', icon: Sparkles },
];

function Hero({ accounts, loading, entries }) {
  const total = accounts?.reduce((s, a) => s + (Number(a.balance) || 0), 0) || 0;
  const { inflow, outflow } = useMemo(() => {
    let i = 0;
    let o = 0;
    (entries || []).forEach((e) => {
      const v = signedAmount(e);
      if (v > 0) i += v;
      else o -= v;
    });
    return { inflow: i, outflow: o };
  }, [entries]);

  const shown = useCountUp(loading ? 0 : total);

  return (
    <div className="surface-hero grain relative overflow-hidden rounded-[28px] p-6 text-white shadow-lift ring-1 ring-white/10 sm:p-9">
      <svg className="pointer-events-none absolute -right-10 -top-10 h-64 w-64 text-white/[0.04]" viewBox="0 0 64 64" aria-hidden>
        <path fillRule="evenodd" fill="currentColor" d="M18 15h13.5C41.2 15 49 22.6 49 32s-7.8 17-17.5 17H18V15zm8 7.5v19h5.3c5.4 0 9.7-4.2 9.7-9.5s-4.3-9.5-9.7-9.5H26z" />
      </svg>
      <div className="relative flex flex-col gap-7 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow flex items-center gap-2 text-gold-300/90">
            <Wallet className="h-3.5 w-3.5" aria-hidden /> Total balance
          </p>
          {loading ? (
            <Skeleton className="mt-4 h-12 w-64 !bg-white/10" />
          ) : (
            <p className="font-display mt-3 text-[44px] font-medium leading-none tabular-nums sm:text-6xl" aria-label={formatINR(total)}>
              <span aria-hidden>{formatINR(shown)}</span>
            </p>
          )}
          <p className="mt-3 text-sm text-ink-300">
            Across {accounts?.length || 0} account{accounts?.length === 1 ? '' : 's'}
          </p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:flex">
          <div className="rounded-2xl bg-white/[0.06] px-4 py-3 ring-1 ring-white/10 backdrop-blur-sm transition-colors hover:bg-white/[0.09]">
            <p className="flex items-center gap-1.5 text-xs text-ink-300">
              <TrendingUp className="h-3.5 w-3.5 text-brand-400" aria-hidden /> Money in
            </p>
            <Money value={inflow} className="mt-1 block text-base font-semibold" />
          </div>
          <div className="rounded-2xl bg-white/[0.06] px-4 py-3 ring-1 ring-white/10 backdrop-blur-sm transition-colors hover:bg-white/[0.09]">
            <p className="flex items-center gap-1.5 text-xs text-ink-300">
              <TrendingDown className="h-3.5 w-3.5 text-ink-300" aria-hidden /> Money out
            </p>
            <Money value={outflow} className="mt-1 block text-base font-semibold" />
          </div>
        </div>
      </div>
      <div className="hairline-gold relative mt-7 opacity-60" aria-hidden />
      <p className="relative mt-3 text-[11px] text-ink-400">In/out based on your most recent activity.</p>
    </div>
  );
}

export default function Dashboard() {
  const { user } = useAuth();
  const { profile } = useProfile();
  const notes = useNotifications();
  const accounts = useAsync(() => Accounts.list(), []);
  const recent = useAsync(() => Transactions.recent(20), []);

  const list = Array.isArray(accounts.data) ? accounts.data : [];
  const entries = Array.isArray(recent.data) ? recent.data : [];
  const total = list.reduce((s, a) => s + (Number(a.balance) || 0), 0);
  const firstName = (profile?.fullName || user?.fullName || '').split(' ')[0];

  return (
    <div className="stagger space-y-7">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow text-gold-600 dark:text-gold-400">
            {new Date().toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long' })}
          </p>
          <h1 className="font-display mt-2 text-[30px] font-medium leading-tight text-ink-900 sm:text-[38px] dark:text-white">
            {greeting()}
            {firstName ? `, ${firstName}` : ''}
          </h1>
        </div>
        {profile?.kycStatus && profile.kycStatus !== 'VERIFIED' && (
          <Link to="/profile" className="inline-flex items-center gap-2 text-sm">
            <Badge tone={KYC_TONE[profile.kycStatus]} icon={ShieldCheck}>
              KYC {profile.kycStatus.toLowerCase()}
            </Badge>
            <span className="font-medium text-ink-700 underline-offset-4 hover:underline dark:text-ink-200">Verify now</span>
          </Link>
        )}
      </div>

      <Hero accounts={list} loading={accounts.loading} entries={entries} />

      <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2 sm:gap-3">
        {ACTIONS.map(({ to, label, icon: Icon }) => (
          <Link
            key={label}
            to={to}
            className="lift group flex flex-col items-center gap-2.5 rounded-2xl border border-ink-900/[0.06] bg-white px-2 py-4 text-center shadow-soft dark:border-white/[0.07] dark:bg-ink-900/80"
          >
            <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-ink-900 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.1)] transition-all duration-300 group-hover:bg-brand-600 group-hover:shadow-glow motion-safe:group-hover:-rotate-3 dark:bg-white/10">
              <Icon className="h-5 w-5" aria-hidden />
            </span>
            <span className="text-xs font-medium text-ink-700 sm:text-sm dark:text-ink-200">{label}</span>
          </Link>
        ))}
      </nav>

      <section aria-labelledby="accounts-h">
        <div className="mb-4 flex items-center justify-between">
          <h2 id="accounts-h" className="font-display text-xl font-medium text-ink-900 dark:text-white">
            Your accounts
          </h2>
          <Link to="/accounts" className="inline-flex items-center gap-1 text-sm font-medium text-ink-500 hover:text-ink-900 dark:hover:text-white">
            Manage <ChevronRight className="h-4 w-4" />
          </Link>
        </div>
        {accounts.loading ? (
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {[0, 1].map((i) => (
              <Skeleton key={i} className="h-40" rounded="rounded-2xl" />
            ))}
          </div>
        ) : accounts.error ? (
          <Card>
            <ErrorState error={accounts.error} onRetry={accounts.reload} compact />
          </Card>
        ) : list.length === 0 ? (
          <Card>
            <EmptyState
              icon={Wallet}
              title="No accounts yet"
              description="Open a savings or current account in seconds to start banking."
              action={<Button to="/accounts?open=1" icon={Plus}>Open an account</Button>}
              compact
            />
          </Card>
        ) : (
          <div className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {list.map((a) => (
              <AccountCard key={a.id} account={a} />
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader
            title="Recent activity"
            subtitle="Latest movements across all accounts"
            action={
              <Button variant="ghost" size="sm" to="/statements" iconRight={ChevronRight}>
                Statements
              </Button>
            }
          />
          {recent.loading ? (
            <SkeletonRows rows={5} />
          ) : recent.error ? (
            <ErrorState error={recent.error} onRetry={recent.reload} compact />
          ) : entries.length === 0 ? (
            <EmptyState icon={Inbox} title="No transactions yet" description="Make a deposit to see your activity here." action={<Button size="sm" to="/move?tab=deposit">Make a deposit</Button>} compact />
          ) : (
            <ul className="-my-1 divide-y divide-ink-900/[0.06] dark:divide-white/[0.06]">
              {entries.slice(0, 6).map((e) => (
                <EntryRow key={e.id} entry={e} />
              ))}
            </ul>
          )}
        </Card>

        <div className="min-w-0 space-y-6 lg:col-span-2">
          <Card>
            <CardHeader title="Balance trend" subtitle="Combined balance over recent activity" />
            {recent.loading || accounts.loading ? (
              <Skeleton className="h-[180px]" rounded="rounded-xl" />
            ) : entries.length < 1 ? (
              <EmptyState icon={TrendingUp} title="Not enough data yet" description="Your trend appears after your first transactions." compact />
            ) : (
              <BalanceChart entries={entries} total={total} />
            )}
          </Card>

          <Card>
            <CardHeader
              title="Notifications"
              action={
                <Button variant="ghost" size="sm" to="/notifications" iconRight={ChevronRight}>
                  All
                </Button>
              }
            />
            {notes.loading ? (
              <SkeletonRows rows={3} />
            ) : notes.items.length === 0 ? (
              <EmptyState icon={Bell} title="You're all caught up" compact />
            ) : (
              <ul className="space-y-3">
                {notes.items.slice(0, 3).map((n) => (
                  <li key={n.id} className="flex gap-3">
                    <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${n.read ? 'bg-transparent' : 'bg-brand-500'}`} aria-label={n.read ? undefined : 'Unread'} />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-ink-900 dark:text-white">{n.title}</p>
                      <p className="line-clamp-2 text-xs text-ink-500 dark:text-ink-400">{n.message}</p>
                      <p className="mt-0.5 text-[11px] text-ink-400">{timeAgo(n.createdAt)}</p>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    </div>
  );
}
