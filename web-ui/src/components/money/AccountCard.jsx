import { Link } from 'react-router-dom';
import { Building2, ChevronRight, PiggyBank } from 'lucide-react';
import AccountNumber from '../ui/AccountNumber';
import Money from '../ui/Money';
import Badge from '../ui/Badge';
import { ACCOUNT_TYPE_LABEL } from '../../lib/format';

export function AccountIcon({ type, className = 'h-10 w-10' }) {
  const Icon = type === 'CURRENT' ? Building2 : PiggyBank;
  const tone = type === 'CURRENT' ? 'bg-gradient-to-b from-sky-50 to-sky-100 text-sky-700 ring-1 ring-sky-600/10 dark:from-sky-500/15 dark:to-sky-500/5 dark:text-sky-300 dark:ring-sky-400/20' : 'bg-gradient-to-b from-brand-50 to-brand-100 text-brand-700 ring-1 ring-brand-600/10 dark:from-brand-500/15 dark:to-brand-500/5 dark:text-brand-300 dark:ring-brand-400/20';
  return (
    <span className={`flex shrink-0 items-center justify-center rounded-xl ${tone} ${className}`}>
      <Icon className="h-5 w-5" aria-hidden />
    </span>
  );
}

export default function AccountCard({ account }) {
  return (
    <Link
      to={`/accounts/${account.id}`}
      className="lift group relative block overflow-hidden rounded-2xl border border-ink-900/[0.06] bg-white p-5 shadow-soft hover:border-ink-900/10 dark:border-white/[0.07] dark:bg-ink-900/80 dark:hover:border-white/15"
    >
      <span className={`pointer-events-none absolute -right-12 -top-12 h-32 w-32 rounded-full opacity-0 blur-2xl transition-opacity duration-500 group-hover:opacity-100 ${account.type === 'CURRENT' ? 'bg-sky-400/20' : 'bg-brand-400/20'}`} aria-hidden />
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <AccountIcon type={account.type} />
          <div className="min-w-0">
            <p className="truncate text-sm font-semibold text-ink-900 dark:text-white">{account.nickname || `${ACCOUNT_TYPE_LABEL[account.type]} account`}</p>
            <AccountNumber value={account.accountNumber} className="text-xs text-ink-500 dark:text-ink-400" />
          </div>
        </div>
        <Badge tone={account.type === 'CURRENT' ? 'info' : 'success'}>{ACCOUNT_TYPE_LABEL[account.type] || account.type}</Badge>
      </div>
      <div className="relative mt-7 flex items-end justify-between">
        <div>
          <p className="eyebrow text-ink-400 dark:text-ink-500">Available balance</p>
          <Money value={account.balance} className="font-display mt-1 block text-[28px] font-medium leading-none text-ink-900 dark:text-white" />
        </div>
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-ink-900/[0.04] text-ink-400 transition-all duration-300 group-hover:bg-ink-900 group-hover:text-white dark:bg-white/5 dark:group-hover:bg-white dark:group-hover:text-ink-900">
          <ChevronRight className="h-4 w-4 transition-transform duration-300 motion-safe:group-hover:translate-x-0.5" aria-hidden />
        </span>
      </div>
    </Link>
  );
}
