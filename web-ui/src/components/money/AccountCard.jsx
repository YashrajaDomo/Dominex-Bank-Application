import { Link } from 'react-router-dom';
import { Building2, ChevronRight, PiggyBank } from 'lucide-react';
import AccountNumber from '../ui/AccountNumber';
import Money from '../ui/Money';
import Badge from '../ui/Badge';
import { ACCOUNT_TYPE_LABEL } from '../../lib/format';

export function AccountIcon({ type, className = 'h-10 w-10' }) {
  const Icon = type === 'CURRENT' ? Building2 : PiggyBank;
  const tone = type === 'CURRENT' ? 'bg-sky-50 text-sky-600 dark:bg-sky-500/10 dark:text-sky-300' : 'bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-300';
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
      className="group block rounded-2xl border border-ink-100 bg-white p-5 shadow-soft transition-all hover:-translate-y-0.5 hover:border-ink-200 hover:shadow-lift dark:border-ink-800 dark:bg-ink-900 dark:hover:border-ink-700"
    >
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
      <div className="mt-6 flex items-end justify-between">
        <div>
          <p className="text-xs text-ink-500 dark:text-ink-400">Available balance</p>
          <Money value={account.balance} className="text-2xl font-semibold tracking-tight text-ink-900 dark:text-white" />
        </div>
        <ChevronRight className="h-5 w-5 text-ink-300 transition-transform group-hover:translate-x-0.5 group-hover:text-ink-500" aria-hidden />
      </div>
    </Link>
  );
}
