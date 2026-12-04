import { useEffect, useRef, useState } from 'react';
import { ArrowUp, BookOpen, Eraser, Lock, MessageSquareText, Receipt, ShieldCheck, Sparkles } from 'lucide-react';
import { Card } from '../components/ui/Card';
import Button from '../components/ui/Button';
import { Select } from '../components/ui/Field';
import AssistantMessage, { TypingIndicator, UserMessage } from '../components/assistant/AssistantMessage';
import { AI, Accounts } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { session } from '../lib/storage';
import { uuid } from '../lib/uuid';
import { accountLabel } from '../lib/format';

const SUGGESTIONS = [
  'What is the minimum balance for a savings account?',
  'Explain my last 3 transactions',
  'How do I dispute a card transaction?',
  'What are the charges for an NEFT transfer?',
  'How do I report a lost debit card?',
];

const MAX_LEN = 1000;

function errorResponse(err) {
  return {
    type: 'error',
    answer: err?.message || 'The assistant is unavailable right now. Please try again in a moment.',
    correlationId: err?.correlationId,
    sources: [],
  };
}

function Welcome({ onPick, name }) {
  return (
    <div className="mx-auto flex max-w-xl flex-col items-center py-8 text-center sm:py-12">
      <span className="surface-hero relative mb-6 flex h-16 w-16 animate-scale-in items-center justify-center rounded-2xl text-gold-300 shadow-lift ring-1 ring-white/10">
        <Sparkles className="h-7 w-7" aria-hidden />
        <span className="absolute -bottom-1 -right-1 flex h-6 w-6 items-center justify-center rounded-full bg-brand-500 text-white ring-4 ring-white dark:ring-ink-900">
          <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
        </span>
      </span>
      <h2 className="font-display text-[26px] font-medium text-ink-900 dark:text-white">Hi{name ? ` ${name}` : ''}, how can I help?</h2>
      <p className="mt-2 text-sm text-ink-500 dark:text-ink-400">
        Ask about Dominex products, fees and policies, or get a plain-English explanation of your recent transactions. Answers cite their sources.
      </p>
      <div className="stagger mt-7 grid w-full gap-2.5 sm:grid-cols-2">
        {SUGGESTIONS.slice(0, 4).map((s) => (
          <button
            key={s}
            onClick={() => onPick(s)}
            className="lift group flex items-start gap-2.5 rounded-2xl border border-ink-900/[0.07] bg-white p-3.5 text-left text-sm text-ink-700 shadow-soft hover:border-brand-400/60 dark:border-white/[0.08] dark:bg-white/[0.03] dark:text-ink-200"
          >
            {/transaction/i.test(s) ? <Receipt className="mt-0.5 h-4 w-4 shrink-0 text-sky-500" /> : <BookOpen className="mt-0.5 h-4 w-4 shrink-0 text-brand-500" />}
            {s}
          </button>
        ))}
      </div>
      <p className="mt-6 flex items-center gap-1.5 text-xs text-ink-400">
        <Lock className="h-3.5 w-3.5" aria-hidden /> Personal data like card or Aadhaar numbers is masked before it reaches the AI.
      </p>
    </div>
  );
}

export default function Assistant() {
  const { user, isAdmin } = useAuth();
  const toast = useToast();
  const storeKey = `dominex.chat.${user?.id || 'anon'}`;
  const [messages, setMessages] = useState(() => session.get(storeKey, []));
  const [input, setInput] = useState('');
  const [pending, setPending] = useState(false);
  const [accounts, setAccounts] = useState([]);
  const [accountId, setAccountId] = useState(() => session.get(`${storeKey}.account`, ''));
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    if (isAdmin) return;
    Accounts.list()
      .then((list) => {
        const arr = Array.isArray(list) ? list : [];
        setAccounts(arr);
        if (!arr.some((a) => String(a.id) === String(accountId))) setAccountId(arr[0]?.id ? String(arr[0].id) : '');
      })
      .catch(() => setAccounts([]));
  }, [isAdmin]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    session.set(storeKey, messages.slice(-60));
  }, [messages, storeKey]);
  useEffect(() => {
    session.set(`${storeKey}.account`, accountId);
  }, [accountId, storeKey]);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [messages, pending]);

  const run = async (userText, call, { action = false } = {}) => {
    if (pending) return;
    const userMsg = { id: uuid(), role: 'user', content: userText, ts: new Date().toISOString(), action };
    setMessages((ms) => [...ms, userMsg]);
    setPending(true);
    try {
      const res = await call();
      setMessages((ms) => [...ms, { id: uuid(), role: 'assistant', response: res, ts: new Date().toISOString() }]);
    } catch (err) {
      if (err?.status === 429) toast.error(err, 'Slow down a little');
      setMessages((ms) => [
        ...ms,
        { id: uuid(), role: 'assistant', response: errorResponse(err), error: { message: err?.message, correlationId: err?.correlationId }, ts: new Date().toISOString() },
      ]);
    } finally {
      setPending(false);
      inputRef.current?.focus();
    }
  };

  const send = (text) => {
    const msg = String(text ?? input).trim();
    if (!msg || pending) return;
    if (msg.length > MAX_LEN) {
      toast.warning('Message too long', `Please keep it under ${MAX_LEN} characters.`);
      return;
    }
    setInput('');
    const body = { message: msg };
    if (accountId) body.accountId = accountId;
    run(msg, () => AI.chat(body));
  };

  const explain = () => {
    const body = { count: 3 };
    if (accountId) body.accountId = accountId;
    const acct = accounts.find((a) => String(a.id) === String(accountId));
    run(`Explain my recent transactions${acct ? ` on ${accountLabel(acct)}` : ''}`, () => AI.explain(body), { action: true });
  };

  const clear = () => {
    setMessages([]);
    session.remove(storeKey);
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const firstName = (user?.fullName || '').split(' ')[0];

  return (
    <div className="flex h-[calc(100dvh-11rem)] min-h-[520px] flex-col lg:h-[calc(100dvh-7rem)]">
      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display flex items-center gap-2 text-[28px] font-medium text-ink-900 sm:text-[32px] dark:text-white">
            Dominex Assistant
            <span className="rounded-full bg-brand-50 px-2 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-brand-700 ring-1 ring-inset ring-brand-200 dark:bg-brand-500/10 dark:text-brand-300 dark:ring-brand-500/30">
              AI
            </span>
          </h1>
          <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">Grounded in Dominex policies, with guardrails and full transparency.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {!isAdmin && accounts.length > 0 && (
            <Select label="Account context" value={accountId} onChange={(e) => setAccountId(e.target.value)} className="w-full sm:w-60">
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {accountLabel(a)}
                </option>
              ))}
            </Select>
          )}
          {!isAdmin && (
            <Button variant="secondary" icon={Receipt} onClick={explain} disabled={pending} className="h-11">
              Explain my recent transactions
            </Button>
          )}
          {messages.length > 0 && (
            <Button variant="ghost" icon={Eraser} onClick={clear} disabled={pending} className="h-11" aria-label="Clear conversation">
              <span className="hidden sm:inline">Clear</span>
            </Button>
          )}
        </div>
      </div>

      <Card padded={false} className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 scrollbar-thin sm:px-6" role="log" aria-live="polite" aria-relevant="additions" aria-label="Conversation">
          {messages.length === 0 && !pending ? (
            <Welcome onPick={(s) => send(s)} name={firstName} />
          ) : (
            <div className="space-y-5">
              {messages.map((m) => (m.role === 'user' ? <UserMessage key={m.id} m={m} /> : <AssistantMessage key={m.id} m={m} />))}
              {pending && <TypingIndicator />}
            </div>
          )}
          <div ref={endRef} />
        </div>

        <div className="border-t border-ink-900/[0.07] bg-white/80 p-3 sm:p-4 dark:border-white/[0.08] dark:bg-ink-900/80">
          {messages.length > 0 && (
            <div className="-mx-1 mb-2.5 flex gap-1.5 overflow-x-auto px-1 pb-1 scrollbar-thin" aria-label="Suggested prompts">
              {SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => send(s)}
                  disabled={pending}
                  className="shrink-0 rounded-full border border-ink-900/[0.08] bg-white px-3 py-1 text-xs text-ink-600 transition-all duration-200 hover:border-brand-400 hover:bg-brand-50 hover:text-ink-900 motion-safe:active:scale-95 disabled:opacity-50 dark:border-white/10 dark:bg-white/[0.03] dark:text-ink-300 dark:hover:bg-brand-500/10"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="flex items-end gap-2 rounded-2xl border border-ink-900/10 bg-white p-1.5 pl-3 shadow-soft transition-[border-color,box-shadow] duration-200 focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-500/15 dark:border-white/10 dark:bg-ink-950"
          >
            <MessageSquareText className="mb-2.5 h-4 w-4 shrink-0 text-ink-400" aria-hidden />
            <label htmlFor="chat-input" className="sr-only">
              Message the assistant
            </label>
            <textarea
              id="chat-input"
              ref={inputRef}
              rows={1}
              value={input}
              maxLength={MAX_LEN + 200}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Ask about fees, limits, policies or your transactions…"
              className="max-h-40 min-h-[40px] flex-1 resize-none bg-transparent py-2 text-sm text-ink-900 placeholder:text-ink-400 focus:outline-none dark:text-white"
              style={{ fieldSizing: 'content' }}
            />
            {input.length > MAX_LEN * 0.8 && (
              <span className={`mb-2.5 text-[11px] tabular-nums ${input.length > MAX_LEN ? 'text-red-500' : 'text-ink-400'}`}>
                {input.length}/{MAX_LEN}
              </span>
            )}
            <button
              type="submit"
              disabled={!input.trim() || pending}
              className="group flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-ink-900 text-white transition-all duration-200 hover:bg-brand-600 hover:shadow-glow motion-safe:active:scale-90 disabled:bg-ink-200 disabled:shadow-none disabled:text-ink-400 dark:bg-brand-500 dark:text-ink-950 dark:disabled:bg-ink-800"
              aria-label="Send message"
            >
              <ArrowUp className="h-4 w-4 transition-transform duration-200 motion-safe:group-hover:-translate-y-0.5" />
            </button>
          </form>
          <p className="mt-2 flex items-center justify-center gap-1.5 text-center text-[11px] text-ink-400">
            <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden /> <span>Responses are AI-generated for information only and are not financial advice. Press Enter to send, Shift+Enter for a new line.</span>
          </p>
        </div>
      </Card>
    </div>
  );
}
