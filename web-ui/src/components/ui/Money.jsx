import { formatINR } from '../../lib/format';

/** INR amount with tabular figures. `signed` shows +/− and colours by direction. */
export default function Money({ value, signed = false, direction, className = '', colored = signed }) {
  const n = Number(value) || 0;
  const isDebit = direction ? direction === 'DEBIT' : n < 0;
  const abs = Math.abs(n);
  const text = signed ? `${isDebit ? '−' : '+'}${formatINR(abs)}` : formatINR(direction ? abs : n);
  const color = colored ? (isDebit ? 'text-ink-900 dark:text-ink-100' : 'text-brand-600 dark:text-brand-400') : '';
  return <span className={`tabular-nums ${color} ${className}`}>{text}</span>;
}
