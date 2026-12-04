import { ArrowDownLeft, ArrowUpRight, Banknote, Landmark } from 'lucide-react';
import Money from '../ui/Money';
import { ENTRY_LABEL, formatDateTime, maskAccount } from '../../lib/format';

const ICON = { DEPOSIT: Banknote, WITHDRAWAL: Landmark, TRANSFER_OUT: ArrowUpRight, TRANSFER_IN: ArrowDownLeft };

export function EntryIcon({ entry }) {
  const Icon = ICON[entry.type] || (entry.direction === 'DEBIT' ? ArrowUpRight : ArrowDownLeft);
  const credit = entry.direction === 'CREDIT';
  return (
    <span
      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
        credit ? 'bg-brand-50 text-brand-600 ring-1 ring-brand-600/10 dark:bg-brand-500/10 dark:text-brand-300 dark:ring-brand-400/20' : 'bg-ink-900/[0.04] text-ink-600 ring-1 ring-ink-900/[0.05] dark:bg-white/5 dark:text-ink-300 dark:ring-white/10'
      }`}
    >
      <Icon className="h-[18px] w-[18px]" aria-hidden />
    </span>
  );
}

export function entryTitle(e) {
  if (e.description) return e.description;
  if (e.type === 'TRANSFER_OUT' && e.counterpartyAccountNumber) return `To ${maskAccount(e.counterpartyAccountNumber)}`;
  if (e.type === 'TRANSFER_IN' && e.counterpartyAccountNumber) return `From ${maskAccount(e.counterpartyAccountNumber)}`;
  return ENTRY_LABEL[e.type] || e.type;
}

export default function EntryRow({ entry, showAccount = true }) {
  return (
    <li className="flex items-center gap-3 py-3">
      <EntryIcon entry={entry} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-ink-900 dark:text-white">{entryTitle(entry)}</p>
        <p className="truncate text-xs text-ink-500 dark:text-ink-400">
          {ENTRY_LABEL[entry.type] || entry.type}
          {showAccount && entry.accountNumber ? ` · ${maskAccount(entry.accountNumber)}` : ''} · {formatDateTime(entry.createdAt)}
        </p>
      </div>
      <div className="shrink-0 whitespace-nowrap text-right">
        <Money value={entry.amount} direction={entry.direction} signed className="text-sm font-semibold" />
        {entry.balanceAfter != null && (
          <p className="text-[11px] text-ink-400 tabular-nums">
            Bal <Money value={entry.balanceAfter} />
          </p>
        )}
      </div>
    </li>
  );
}
