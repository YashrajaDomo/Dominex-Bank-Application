import { useState } from 'react';
import { CreditCard, FileBadge, Plane } from 'lucide-react';
import { Input } from '../ui/Field';
import Button from '../ui/Button';
import { KYC_DOCS, kycError, normalizeDocNumber } from '../../lib/validation';

const ICONS = { AADHAAR: FileBadge, PAN: CreditCard, PASSPORT: Plane };

export default function KycForm({ onSubmit, submitText = 'Verify identity', secondary }) {
  const [type, setType] = useState('AADHAAR');
  const [num, setNum] = useState('');
  const [touched, setTouched] = useState(false);
  const [loading, setLoading] = useState(false);
  const error = kycError(type, num);

  const submit = async (e) => {
    e.preventDefault();
    setTouched(true);
    if (error) return;
    setLoading(true);
    try {
      await onSubmit({ documentType: type, documentNumber: normalizeDocNumber(type, num) });
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      <fieldset>
        <legend className="mb-2 text-sm font-medium text-ink-700 dark:text-ink-200">Document type</legend>
        <div className="grid grid-cols-3 gap-2">
          {Object.entries(KYC_DOCS).map(([key, spec]) => {
            const Icon = ICONS[key];
            const active = key === type;
            return (
              <label
                key={key}
                className={`flex cursor-pointer flex-col items-center gap-1.5 rounded-xl border px-3 py-3 text-sm font-medium transition-all focus-within:ring-4 focus-within:ring-brand-500/15 ${
                  active
                    ? 'border-brand-500 bg-brand-50 text-brand-800 dark:bg-brand-500/10 dark:text-brand-200'
                    : 'border-ink-200 text-ink-600 hover:border-ink-300 dark:border-ink-700 dark:text-ink-300'
                }`}
              >
                <input type="radio" name="docType" value={key} checked={active} onChange={() => setType(key)} className="sr-only" />
                <Icon className="h-5 w-5" aria-hidden />
                {spec.label}
              </label>
            );
          })}
        </div>
      </fieldset>
      <Input
        label={`${KYC_DOCS[type].label} number`}
        placeholder={KYC_DOCS[type].placeholder}
        value={num}
        onChange={(e) => setNum(e.target.value)}
        onBlur={() => setTouched(true)}
        error={touched ? error || undefined : undefined}
        hint={`${KYC_DOCS[type].hint}. Only the last 4 characters are stored.`}
        autoComplete="off"
        inputClassName="font-mono uppercase tracking-wider"
      />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {secondary}
        <Button type="submit" loading={loading} loadingText="Verifying…">
          {submitText}
        </Button>
      </div>
    </form>
  );
}
