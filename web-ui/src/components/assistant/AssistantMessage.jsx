import { AlertTriangle, Ban, BookOpen, Headset, Receipt, SearchX, ShieldAlert, Sparkles } from 'lucide-react';
import Markdown from './Markdown';
import SourceChip from './SourceChip';
import DetailsPanel from './DetailsPanel';
import { formatTime } from '../../lib/format';

const DEFAULT_DISCLAIMER = 'AI-generated response for information only. Not financial advice.';

const CONFIDENCE = {
  high: 'bg-brand-50 text-brand-700 ring-brand-200 dark:bg-brand-500/10 dark:text-brand-300 dark:ring-brand-500/30',
  medium: 'bg-amber-50 text-amber-700 ring-amber-200 dark:bg-amber-500/10 dark:text-amber-300 dark:ring-amber-500/30',
  low: 'bg-red-50 text-red-700 ring-red-200 dark:bg-red-500/10 dark:text-red-300 dark:ring-red-500/30',
};

const TYPES = {
  rag: { label: 'From Dominex policies', icon: BookOpen, card: 'border-ink-900/[0.07] bg-white dark:border-white/[0.08] dark:bg-ink-900', iconCls: 'text-brand-600 dark:text-brand-400' },
  transactions: { label: 'Transaction insight', icon: Receipt, card: 'border-ink-900/[0.07] bg-white dark:border-white/[0.08] dark:bg-ink-900', iconCls: 'text-sky-600 dark:text-sky-400' },
  not_found: {
    label: "Not covered by our documents",
    icon: SearchX,
    card: 'border-amber-200 bg-amber-50/60 dark:border-amber-500/25 dark:bg-amber-500/[0.06]',
    iconCls: 'text-amber-600 dark:text-amber-400',
  },
  refusal: {
    label: "Outside what I can help with",
    icon: Ban,
    card: 'border-ink-200 bg-ink-50 dark:border-ink-700 dark:bg-ink-850',
    iconCls: 'text-ink-500 dark:text-ink-300',
  },
  blocked: {
    label: 'Blocked by safety guardrails',
    icon: ShieldAlert,
    card: 'border-red-200 bg-red-50/70 dark:border-red-500/30 dark:bg-red-500/[0.07]',
    iconCls: 'text-red-600 dark:text-red-400',
  },
  escalation: {
    label: 'Escalated to a specialist',
    icon: Headset,
    card: 'border-violet-200 bg-violet-50/60 dark:border-violet-500/30 dark:bg-violet-500/[0.07]',
    iconCls: 'text-violet-600 dark:text-violet-300',
  },
  error: {
    label: 'Something went wrong',
    icon: AlertTriangle,
    card: 'border-red-300 border-dashed bg-white dark:border-red-500/40 dark:bg-ink-900',
    iconCls: 'text-red-600 dark:text-red-400',
  },
};

export function TypingIndicator() {
  return (
    <div className="flex animate-fade-in items-start gap-3" role="status" aria-label="Assistant is typing">
      <Avatar />
      <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-md border border-ink-900/[0.07] bg-white px-4 py-3.5 shadow-soft dark:border-white/[0.08] dark:bg-ink-900">
        {[0, 1, 2].map((i) => (
          <span key={i} className="h-2 w-2 animate-bounce-dot rounded-full bg-ink-400" style={{ animationDelay: `${i * 0.16}s` }} />
        ))}
      </div>
    </div>
  );
}

export function Avatar() {
  return (
    <span className="surface-hero flex h-8 w-8 shrink-0 items-center justify-center rounded-xl text-gold-300 shadow-sm ring-1 ring-white/10">
      <Sparkles className="h-4 w-4" aria-hidden />
    </span>
  );
}

export function UserMessage({ m }) {
  return (
    <div className="flex animate-slide-up justify-end">
      <div className="max-w-[85%] sm:max-w-[75%]">
        <div className="rounded-2xl rounded-tr-md bg-gradient-to-b from-ink-800 to-ink-900 px-4 py-2.5 text-sm leading-relaxed text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.08),0_8px_20px_-10px_rgb(11_17_32/0.5)] dark:from-brand-600 dark:to-brand-700">
          {m.action && <span className="mb-0.5 block text-[11px] font-medium uppercase tracking-wide text-brand-300 dark:text-brand-100">Quick action</span>}
          <span className="whitespace-pre-wrap">{m.content}</span>
        </div>
        <p className="mt-1 text-right text-[11px] text-ink-400">{formatTime(m.ts)}</p>
      </div>
    </div>
  );
}

export default function AssistantMessage({ m }) {
  const r = m.response || {};
  const type = TYPES[r.type] ? r.type : 'rag';
  const T = TYPES[type];
  const Icon = T.icon;
  const sources = Array.isArray(r.sources) ? r.sources : [];
  const isEscalation = type === 'escalation' || r.escalated;

  return (
    <div className="flex animate-slide-up items-start gap-3">
      <Avatar />
      <div className="min-w-0 max-w-[92%] flex-1 sm:max-w-[85%]">
        <div className={`rounded-2xl rounded-tl-md border p-4 shadow-soft ${T.card}`}>
          <div className="mb-2.5 flex flex-wrap items-center gap-2">
            <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${T.iconCls}`}>
              <Icon className="h-4 w-4" aria-hidden /> {T.label}
            </span>
            {r.confidence && type !== 'error' && (
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ring-1 ring-inset ${CONFIDENCE[r.confidence] || CONFIDENCE.medium}`}>
                {r.confidence} confidence
              </span>
            )}
          </div>

          {isEscalation && (
            <div className="mb-3 flex items-start gap-3 rounded-xl bg-white/80 p-3 ring-1 ring-violet-200 dark:bg-ink-900/60 dark:ring-violet-500/30">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-violet-600 text-white">
                <Headset className="h-4 w-4" aria-hidden />
              </span>
              <div>
                <p className="text-sm font-semibold text-ink-900 dark:text-white">A banking specialist will contact you</p>
                <p className="text-xs text-ink-500 dark:text-ink-400">Your request has been added to our support queue. We usually respond within one business day.</p>
              </div>
            </div>
          )}

          {r.answer ? <Markdown>{r.answer}</Markdown> : <p className="text-sm text-ink-500">No answer was returned.</p>}

          {type === 'error' && m.error?.correlationId && !r.correlationId && (
            <p className="mt-2 font-mono text-[11px] text-ink-400">Ref: {m.error.correlationId}</p>
          )}

          {sources.length > 0 && (
            <div className="mt-4 border-t border-ink-900/[0.07] pt-3 dark:border-white/[0.08]">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-ink-400">Sources</p>
              <div className="flex flex-wrap gap-1.5">
                {sources.map((s, i) => (
                  <SourceChip key={s.chunkId || i} source={s} index={i} />
                ))}
              </div>
            </div>
          )}

          {m.response && type !== 'error' && <DetailsPanel r={r} />}
          {type === 'error' && r.correlationId && <DetailsPanel r={r} />}
        </div>
        <p className="mt-1.5 flex flex-wrap items-center gap-x-2 text-[11px] text-ink-400">
          <span>{r.disclaimer || DEFAULT_DISCLAIMER}</span>
          <span aria-hidden>·</span>
          <span>{formatTime(m.ts)}</span>
        </p>
      </div>
    </div>
  );
}
