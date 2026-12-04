import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, FileText, RotateCcw } from 'lucide-react';
import { Select, Input } from '../ui/Field';
import Button from '../ui/Button';
import AmountInput from './AmountInput';
import ReviewPanel from './ReviewPanel';
import Receipt from './Receipt';
import { Transactions } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { accountLabel, formatDateTime, formatINR } from '../../lib/format';
import { amountError } from '../../lib/validation';

/** Deposit or withdrawal: form → review → receipt. */
export default function CashFlow({ kind, accounts, defaultAccountId, onDone }) {
  const isDeposit = kind === 'deposit';
  const toast = useToast();
  const [step, setStep] = useState('form');
  const [accountId, setAccountId] = useState(defaultAccountId || accounts[0]?.id || '');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const busy = useRef(false);

  useEffect(() => {
    if (!accountId && accounts[0]) setAccountId(accounts[0].id);
  }, [accounts, accountId]);

  const account = accounts.find((a) => String(a.id) === String(accountId));
  const amtErr = amountError(amount, { max: isDeposit ? undefined : Number(account?.balance ?? Infinity) });
  const errors = { accountId: account ? null : 'Choose an account', amount: amtErr };

  const review = (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (errors.accountId || errors.amount) return;
    setError(null);
    setStep('review');
  };

  const confirm = async () => {
    if (busy.current) return;
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      const body = { accountId: account.id, amount: Number(amount) };
      if (description.trim()) body.description = description.trim();
      const res = await (isDeposit ? Transactions.deposit(body) : Transactions.withdraw(body));
      setResult(res);
      setStep('done');
      toast.success(isDeposit ? 'Deposit successful' : 'Withdrawal successful', `New balance ${formatINR(res?.balance)}`);
      onDone?.();
    } catch (err) {
      setError(err);
      toast.error(err, isDeposit ? 'Deposit failed' : 'Withdrawal failed');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const reset = () => {
    setStep('form');
    setAmount('');
    setDescription('');
    setSubmitted(false);
    setResult(null);
    setError(null);
  };

  if (step === 'done' && result) {
    const t = result.transaction || {};
    return (
      <Receipt
        title={isDeposit ? 'Money added' : 'Cash withdrawn'}
        amount={t.amount ?? amount}
        rows={[
          { label: 'Account', value: accountLabel(account) },
          { label: 'Description', value: t.description || description },
          { label: 'Reference', value: t.reference || t.id, mono: true, copy: t.reference || t.id },
          { label: 'Date', value: formatDateTime(t.createdAt || new Date().toISOString()) },
          { label: 'New balance', value: formatINR(result.balance) },
        ]}
        actions={
          <>
            <Button variant="secondary" icon={FileText} to={`/statements?account=${account?.id}`}>
              View statement
            </Button>
            <Button icon={RotateCcw} onClick={reset}>
              {isDeposit ? 'New deposit' : 'New withdrawal'}
            </Button>
          </>
        }
      />
    );
  }

  if (step === 'review') {
    return (
      <div>
        <ReviewPanel
          heading={isDeposit ? 'You are depositing' : 'You are withdrawing'}
          amount={amount}
          rows={[
            { label: isDeposit ? 'Into' : 'From', value: accountLabel(account) },
            { label: 'Current balance', value: formatINR(account?.balance) },
            {
              label: 'Balance after',
              value: formatINR((Number(account?.balance) || 0) + (isDeposit ? 1 : -1) * Number(amount)),
            },
            { label: 'Description', value: description.trim() },
          ]}
          note="Please check the details. This action cannot be undone once confirmed."
        />
        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300" role="alert">
            {error.message}
            {error.correlationId && <span className="mt-1 block font-mono text-[11px] opacity-70">Ref: {error.correlationId}</span>}
          </div>
        )}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep('form')} disabled={loading}>
            Edit
          </Button>
          <Button variant="accent" size="lg" onClick={confirm} loading={loading} loadingText="Processing…">
            Confirm {isDeposit ? 'deposit' : 'withdrawal'} of {formatINR(amount)}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={review} noValidate className="space-y-5">
      <Select label={isDeposit ? 'Deposit into' : 'Withdraw from'} value={accountId} onChange={(e) => setAccountId(e.target.value)} error={submitted ? errors.accountId : undefined}>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {accountLabel(a)} — {formatINR(a.balance)}
          </option>
        ))}
      </Select>
      <AmountInput
        value={amount}
        onChange={setAmount}
        error={(submitted || amount) && amtErr ? amtErr : undefined}
        available={isDeposit ? undefined : account?.balance}
        onMax={isDeposit ? undefined : () => setAmount(String(Number(account?.balance || 0).toFixed(2)))}
      />
      {isDeposit && (
        <div className="flex flex-wrap gap-2" aria-label="Quick amounts">
          {[1000, 5000, 10000, 25000].map((v) => (
            <button
              type="button"
              key={v}
              onClick={() => setAmount(String(v))}
              className="rounded-full border border-ink-200 px-3 py-1 text-xs font-medium text-ink-600 hover:border-brand-400 hover:text-brand-700 dark:border-ink-700 dark:text-ink-300"
            >
              +{formatINR(v).replace('.00', '')}
            </button>
          ))}
        </div>
      )}
      <Input label="Description" optional placeholder={isDeposit ? 'e.g. Salary top-up' : 'e.g. ATM cash'} value={description} onChange={(e) => setDescription(e.target.value)} maxLength={140} />
      <div className="flex justify-end">
        <Button type="submit" size="lg" iconRight={ArrowRight}>
          Review
        </Button>
      </div>
    </form>
  );
}
