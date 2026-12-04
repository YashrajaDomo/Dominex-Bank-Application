import { useState } from 'react';
import { Check, Copy, Eye, EyeOff } from 'lucide-react';
import { groupAccount, maskAccount } from '../../lib/format';
import { useCopy } from '../../hooks/useCopy';
import { useToast } from '../../context/ToastContext';

/** Masked account number (•••• 1234) with reveal + copy controls. */
export default function AccountNumber({ value, className = '', light = false, showControls = true }) {
  const [shown, setShown] = useState(false);
  const { copied, copy } = useCopy();
  const toast = useToast();
  const btn = light
    ? 'text-white/60 hover:bg-white/10 hover:text-white'
    : 'text-ink-400 hover:bg-ink-100 hover:text-ink-700 dark:hover:bg-ink-800 dark:hover:text-ink-200';
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <span className="font-mono tabular-nums tracking-wide" aria-label={shown ? `Account number ${value}` : `Account ending ${String(value).slice(-4)}`}>
        {shown ? groupAccount(value) : maskAccount(value)}
      </span>
      {showControls && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setShown((s) => !s);
            }}
            className={`rounded-md p-1 transition-colors ${btn}`}
            aria-label={shown ? 'Hide account number' : 'Reveal account number'}
            aria-pressed={shown}
          >
            {shown ? <EyeOff className="h-3.5 w-3.5" /> : <Eye className="h-3.5 w-3.5" />}
          </button>
          <button
            type="button"
            onClick={async (e) => {
              e.preventDefault();
              e.stopPropagation();
              if (await copy(String(value))) toast.success('Account number copied');
            }}
            className={`rounded-md p-1 transition-colors ${btn}`}
            aria-label="Copy account number"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-brand-500" /> : <Copy className="h-3.5 w-3.5" />}
          </button>
        </>
      )}
    </span>
  );
}
