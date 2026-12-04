import { useState } from 'react';
import { Building2, Check, PiggyBank } from 'lucide-react';
import { Input } from '../ui/Field';
import Button from '../ui/Button';

const TYPES = [
  { value: 'SAVINGS', label: 'Savings', icon: PiggyBank, text: 'Earn interest on everyday balances.' },
  { value: 'CURRENT', label: 'Current', icon: Building2, text: 'High-volume payments for business needs.' },
];

export default function OpenAccountForm({ onSubmit, submitText = 'Open account', secondary }) {
  const [type, setType] = useState('SAVINGS');
  const [nickname, setNickname] = useState('');
  const [loading, setLoading] = useState(false);
  const nickErr = nickname.length > 40 ? 'Keep the nickname under 40 characters' : undefined;

  const submit = async (e) => {
    e.preventDefault();
    if (nickErr) return;
    setLoading(true);
    try {
      const body = { type };
      if (nickname.trim()) body.nickname = nickname.trim();
      await onSubmit(body);
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink-700 dark:text-ink-200">Account type</legend>
        <div className="grid gap-3 sm:grid-cols-2">
          {TYPES.map(({ value, label, icon: Icon, text }) => {
            const active = value === type;
            return (
              <label
                key={value}
                className={`relative flex cursor-pointer gap-3 rounded-2xl border p-4 transition-all focus-within:ring-4 focus-within:ring-brand-500/15 ${
                  active ? 'border-brand-500 bg-brand-50/60 dark:bg-brand-500/10' : 'border-ink-200 hover:border-ink-300 dark:border-ink-700'
                }`}
              >
                <input type="radio" name="accountType" value={value} checked={active} onChange={() => setType(value)} className="sr-only" />
                <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${active ? 'bg-brand-500 text-white' : 'bg-ink-100 text-ink-500 dark:bg-ink-800'}`}>
                  <Icon className="h-5 w-5" aria-hidden />
                </span>
                <span>
                  <span className="block text-sm font-semibold text-ink-900 dark:text-white">{label}</span>
                  <span className="block text-xs text-ink-500 dark:text-ink-400">{text}</span>
                </span>
                {active && <Check className="absolute right-3 top-3 h-4 w-4 text-brand-600" aria-hidden />}
              </label>
            );
          })}
        </div>
      </fieldset>
      <Input label="Nickname" optional placeholder="e.g. Rainy day fund" value={nickname} onChange={(e) => setNickname(e.target.value)} error={nickErr} maxLength={60} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {secondary}
        <Button type="submit" loading={loading} loadingText="Opening…">
          {submitText}
        </Button>
      </div>
    </form>
  );
}
