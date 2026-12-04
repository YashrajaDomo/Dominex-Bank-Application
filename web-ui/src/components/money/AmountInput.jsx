import { Input } from '../ui/Field';
import { formatINR } from '../../lib/format';

export default function AmountInput({ value, onChange, error, available, onMax, label = 'Amount', ...rest }) {
  return (
    <Input
      label={label}
      prefix="₹"
      inputMode="decimal"
      autoComplete="off"
      placeholder="0.00"
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/[^\d.]/g, ''))}
      error={error}
      hint={available != null ? `Available: ${formatINR(available)}` : undefined}
      inputClassName="text-lg font-semibold tabular-nums"
      suffix={
        onMax ? (
          <button type="button" onClick={onMax} className="rounded-md px-2 py-1 text-xs font-semibold text-brand-700 hover:bg-brand-50 dark:text-brand-300 dark:hover:bg-brand-500/10">
            Max
          </button>
        ) : null
      }
      {...rest}
    />
  );
}
