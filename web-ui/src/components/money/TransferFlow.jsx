import { useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, FileText, RotateCcw, Send, UserRound } from 'lucide-react';
import { Input, Select } from '../ui/Field';
import Button from '../ui/Button';
import Spinner from '../ui/Spinner';
import AmountInput from './AmountInput';
import ReviewPanel from './ReviewPanel';
import Receipt from './Receipt';
import { Accounts, Transactions } from '../../lib/api';
import { useToast } from '../../context/ToastContext';
import { ACCOUNT_TYPE_LABEL, accountLabel, formatDateTime, formatINR, groupAccount, maskAccount } from '../../lib/format';
import { amountError } from '../../lib/validation';
import { uuid } from '../../lib/uuid';

function RecipientStatus({ lookup }) {
  if (lookup.state === 'loading')
    return (
      <p className="mt-2 flex items-center gap-2 text-xs text-ink-500" aria-live="polite">
        <Spinner className="h-3.5 w-3.5" /> Looking up recipient…
      </p>
    );
  if (lookup.state === 'found')
    return (
      <div className="mt-2 flex items-center gap-3 rounded-xl border border-brand-200 bg-brand-50/70 px-3 py-2.5 dark:border-brand-500/30 dark:bg-brand-500/10" aria-live="polite">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-white text-brand-600 dark:bg-ink-900">
          <UserRound className="h-4 w-4" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-ink-900 dark:text-white">{lookup.data.holderName}</p>
          <p className="text-xs text-ink-500 dark:text-ink-400">
            {ACCOUNT_TYPE_LABEL[lookup.data.type] || lookup.data.type} account · {maskAccount(lookup.data.accountNumber)}
          </p>
        </div>
        <CheckCircle2 className="h-5 w-5 text-brand-600" aria-label="Recipient verified" />
      </div>
    );
  if (lookup.state === 'error')
    return (
      <p className="mt-2 flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400" role="alert">
        <AlertCircle className="h-3.5 w-3.5" /> {lookup.message}
      </p>
    );
  return null;
}

/** Transfer: form (with recipient lookup) → review (requestId minted) → receipt. */
export default function TransferFlow({ accounts, defaultAccountId, onDone }) {
  const toast = useToast();
  const [step, setStep] = useState('form');
  const [fromId, setFromId] = useState(defaultAccountId || accounts[0]?.id || '');
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [lookup, setLookup] = useState({ state: 'idle' });
  const [requestId, setRequestId] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [result, setResult] = useState(null);
  const busy = useRef(false);
  const lookupSeq = useRef(0);

  useEffect(() => {
    if (!fromId && accounts[0]) setFromId(accounts[0].id);
  }, [accounts, fromId]);

  const from = accounts.find((a) => String(a.id) === String(fromId));
  const ownAccount = accounts.find((a) => a.accountNumber === to);
  const fromNumber = from?.accountNumber;

  // Look the recipient up as soon as 12 digits are entered.
  useEffect(() => {
    if (to.length !== 12) {
      setLookup({ state: 'idle' });
      return undefined;
    }
    if (fromNumber && to === fromNumber) {
      setLookup({ state: 'error', message: "You can't transfer to the same account" });
      return undefined;
    }
    const seq = ++lookupSeq.current;
    setLookup({ state: 'loading' });
    const t = setTimeout(async () => {
      try {
        const data = await Accounts.lookup(to);
        if (seq === lookupSeq.current) setLookup({ state: 'found', data });
      } catch (e) {
        if (seq !== lookupSeq.current) return;
        setLookup({
          state: 'error',
          message: e.status === 404 ? 'No Kestrel account found with this number' : e.message,
        });
      }
    }, 300);
    return () => clearTimeout(t);
  }, [to, fromNumber]);

  const amtErr = amountError(amount, { max: Number(from?.balance ?? Infinity) });
  const toErr = !to ? 'Enter the recipient account number' : to.length !== 12 ? 'Account numbers have 12 digits' : lookup.state === 'error' ? lookup.message : lookup.state !== 'found' ? 'Verify the recipient first' : null;

  const goReview = (e) => {
    e.preventDefault();
    setSubmitted(true);
    if (!from || amtErr || toErr) return;
    setError(null);
    setRequestId(uuid()); // one idempotency key per review
    setStep('review');
  };

  const confirm = async () => {
    if (busy.current) return; // guard against double clicks
    busy.current = true;
    setLoading(true);
    setError(null);
    try {
      const body = { fromAccountId: from.id, toAccountNumber: to, amount: Number(amount), requestId };
      if (note.trim()) body.description = note.trim();
      const res = await Transactions.transfer(body);
      setResult(res);
      setStep('done');
      if (res?.replayed) toast.info('Transfer already processed', 'We returned the original result — no double debit.');
      else toast.success('Transfer sent', `${formatINR(amount)} to ${lookup.data?.holderName || maskAccount(to)}`);
      onDone?.();
    } catch (err) {
      setError(err);
      toast.error(err, 'Transfer failed');
    } finally {
      busy.current = false;
      setLoading(false);
    }
  };

  const reset = () => {
    setStep('form');
    setTo('');
    setAmount('');
    setNote('');
    setSubmitted(false);
    setResult(null);
    setError(null);
    setRequestId(null);
  };

  if (step === 'done' && result) {
    const t = result.transfer || {};
    return (
      <Receipt
        title={result.replayed ? 'Transfer completed earlier' : 'Transfer complete'}
        amount={t.amount ?? amount}
        replayed={!!result.replayed}
        rows={[
          { label: 'To', value: `${lookup.data?.holderName || ''} · ${maskAccount(t.toAccountNumber || to)}` },
          { label: 'From', value: accountLabel(from) },
          { label: 'Note', value: t.description || note },
          { label: 'Status', value: t.status || 'COMPLETED' },
          { label: 'Transfer ID', value: t.id, mono: true, copy: t.id },
          { label: 'Request ID', value: (t.requestId || requestId || '').slice(0, 18) + '…', mono: true, copy: t.requestId || requestId },
          { label: 'Date', value: formatDateTime(t.createdAt || new Date().toISOString()) },
          { label: 'New balance', value: formatINR(result.balance) },
        ]}
        actions={
          <>
            <Button variant="secondary" icon={FileText} to={`/statements?account=${from?.id}`}>
              View statement
            </Button>
            <Button icon={RotateCcw} onClick={reset}>
              New transfer
            </Button>
          </>
        }
      />
    );
  }

  if (step === 'review') {
    const isNetwork = error && (error.code === 'NETWORK_ERROR' || error.status >= 500);
    return (
      <div>
        <ReviewPanel
          heading="You are sending"
          amount={amount}
          rows={[
            { label: 'To', value: <>{lookup.data?.holderName}<span className="block text-xs font-normal text-ink-500">{ACCOUNT_TYPE_LABEL[lookup.data?.type] || ''} · {groupAccount(to)}</span></> },
            { label: 'From', value: accountLabel(from) },
            { label: 'Balance after', value: formatINR((Number(from?.balance) || 0) - Number(amount)) },
            { label: 'Note', value: note.trim() },
            { label: 'Request ID', value: <span className="font-mono text-xs">{requestId?.slice(0, 13)}…</span> },
          ]}
          note="Transfers are instant and can't be reversed. Retrying uses the same request ID, so you'll never be charged twice."
        />
        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300" role="alert">
            <p className="font-medium">{error.message}</p>
            {isNetwork && <p className="mt-1 text-xs">It's safe to retry — the same request ID will be reused.</p>}
            {error.correlationId && <span className="mt-1 block font-mono text-[11px] opacity-70">Ref: {error.correlationId}</span>}
          </div>
        )}
        <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
          <Button variant="secondary" icon={ArrowLeft} onClick={() => setStep('form')} disabled={loading}>
            Edit
          </Button>
          <Button variant="accent" size="lg" icon={Send} onClick={confirm} loading={loading} loadingText="Sending…">
            {error && isNetwork ? 'Retry' : 'Send'} {formatINR(amount)}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={goReview} noValidate className="space-y-5">
      <Select label="From account" value={fromId} onChange={(e) => setFromId(e.target.value)}>
        {accounts.map((a) => (
          <option key={a.id} value={a.id}>
            {accountLabel(a)} — {formatINR(a.balance)}
          </option>
        ))}
      </Select>
      <div>
        <Input
          label="Recipient account number"
          inputMode="numeric"
          autoComplete="off"
          placeholder="12-digit account number"
          value={groupAccount(to)}
          onChange={(e) => setTo(e.target.value.replace(/\D/g, '').slice(0, 12))}
          error={submitted && toErr && lookup.state !== 'error' ? toErr : undefined}
          inputClassName="font-mono tracking-wider"
          hint={ownAccount && ownAccount.id !== from?.id ? 'This is one of your own accounts.' : undefined}
        />
        <RecipientStatus lookup={lookup} />
        {accounts.length > 1 && !to && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            <span className="text-xs text-ink-400">Your accounts:</span>
            {accounts
              .filter((a) => a.id !== from?.id)
              .map((a) => (
                <button type="button" key={a.id} onClick={() => setTo(a.accountNumber)} className="rounded-full bg-ink-100 px-2.5 py-0.5 text-xs font-medium text-ink-600 hover:bg-ink-200 dark:bg-ink-800 dark:text-ink-300">
                  {a.nickname || ACCOUNT_TYPE_LABEL[a.type]} {maskAccount(a.accountNumber)}
                </button>
              ))}
          </div>
        )}
      </div>
      <AmountInput
        value={amount}
        onChange={setAmount}
        error={(submitted || amount) && amtErr ? amtErr : undefined}
        available={from?.balance}
        onMax={() => setAmount(String(Number(from?.balance || 0).toFixed(2)))}
      />
      <Input label="Note" optional placeholder="e.g. Rent for December" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} />
      <div className="flex justify-end">
        <Button type="submit" size="lg" iconRight={ArrowRight} disabled={lookup.state === 'loading'}>
          Review transfer
        </Button>
      </div>
    </form>
  );
}
