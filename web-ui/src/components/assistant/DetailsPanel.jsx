import { useState } from 'react';
import { ChevronDown, Cpu, Gauge, ShieldCheck, Wrench } from 'lucide-react';
import Badge from '../ui/Badge';
import CopyButton from '../ui/CopyButton';
import { formatNumber, formatUSD } from '../../lib/format';

export const OUTCOME_TONE = {
  allowed: 'success',
  blocked_injection: 'danger',
  content_filtered: 'danger',
  refused_scope: 'warning',
  refused_action: 'warning',
  not_found: 'neutral',
  escalated: 'violet',
};

function Section({ icon: Icon, title, children }) {
  return (
    <div>
      <p className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-ink-400">
        <Icon className="h-3.5 w-3.5" aria-hidden /> {title}
      </p>
      {children}
    </div>
  );
}

function KV({ k, v, mono }) {
  return (
    <div className="flex items-center justify-between gap-3 py-1">
      <dt className="text-ink-500 dark:text-ink-400">{k}</dt>
      <dd className={`min-w-0 truncate text-right text-ink-800 dark:text-ink-100 ${mono ? 'font-mono text-[11px]' : 'font-medium'}`}>{v ?? '—'}</dd>
    </div>
  );
}

/** Collapsible "Details": guardrails, PII masking, tool calls, usage and tracing. */
export default function DetailsPanel({ r }) {
  const [open, setOpen] = useState(false);
  const g = r.guardrails || {};
  const u = r.usage || {};
  const tools = Array.isArray(r.toolCalls) ? r.toolCalls : [];
  return (
    <div className="mt-3">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex items-center gap-1 rounded-md text-xs font-medium text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100"
      >
        <ChevronDown className={`h-3.5 w-3.5 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />
        Details
        {g.outcome && (
          <Badge tone={OUTCOME_TONE[g.outcome] || 'neutral'} className="ml-1 !py-0 !text-[10px]">
            {g.outcome}
          </Badge>
        )}
      </button>
      {open && (
        <div className="mt-2 grid animate-fade-in gap-5 rounded-xl border border-ink-900/[0.07] bg-ink-50/70 p-4 text-xs sm:grid-cols-2 dark:border-white/[0.08] dark:bg-ink-950/50">
          <Section icon={ShieldCheck} title="Guardrails">
            <dl>
              <KV k="Outcome" v={g.outcome && <Badge tone={OUTCOME_TONE[g.outcome] || 'neutral'}>{g.outcome}</Badge>} />
              <KV k="Scope" v={g.scope} />
              <KV k="Injection detected" v={g.injectionDetected == null ? '—' : g.injectionDetected ? 'Yes' : 'No'} />
              <KV k="PII masked" v={g.piiMasked == null ? '—' : g.piiMasked ? 'Yes' : 'No'} />
              <KV
                k="PII types"
                v={
                  g.piiTypes?.length ? (
                    <span className="inline-flex flex-wrap justify-end gap-1">
                      {g.piiTypes.map((t) => (
                        <Badge key={t} tone="warning" className="!text-[10px]">{t}</Badge>
                      ))}
                    </span>
                  ) : (
                    'None'
                  )
                }
              />
            </dl>
            {r.maskedMessage && (
              <div className="mt-2">
                <p className="mb-1 text-ink-500 dark:text-ink-400">Message as sent to the model</p>
                <p className="rounded-lg border border-ink-200 bg-white p-2 font-mono text-[11px] leading-relaxed text-ink-700 dark:border-ink-700 dark:bg-ink-900 dark:text-ink-200">{r.maskedMessage}</p>
              </div>
            )}
          </Section>

          <Section icon={Gauge} title="Usage">
            <dl>
              <KV k="Prompt tokens" v={formatNumber(u.promptTokens)} />
              <KV k="Completion tokens" v={formatNumber(u.completionTokens)} />
              <KV k="Total tokens" v={formatNumber(u.totalTokens)} />
              <KV k="Estimated cost" v={u.estimatedCostUsd != null ? formatUSD(u.estimatedCostUsd) : '—'} />
              <KV k="Latency" v={r.latencyMs != null ? `${formatNumber(r.latencyMs)} ms` : '—'} />
            </dl>
          </Section>

          <Section icon={Wrench} title={`Tool calls (${tools.length})`}>
            {tools.length === 0 ? (
              <p className="text-ink-400">No tools were called.</p>
            ) : (
              <ul className="space-y-2">
                {tools.map((t, i) => (
                  <li key={i} className="rounded-lg border border-ink-200 bg-white p-2 dark:border-ink-700 dark:bg-ink-900">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-[11px] font-semibold text-ink-800 dark:text-ink-100">{t.name}</span>
                      <Badge tone={t.status === 'executed' ? 'success' : t.status === 'denied' ? 'danger' : 'neutral'}>{t.status}</Badge>
                    </div>
                    <pre className="mt-1.5 overflow-x-auto whitespace-pre-wrap break-all font-mono text-[10.5px] text-ink-500 dark:text-ink-400">{JSON.stringify(t.arguments ?? {}, null, 0)}</pre>
                    {t.resultCount != null && <p className="mt-1 text-ink-400">{t.resultCount} result(s)</p>}
                  </li>
                ))}
              </ul>
            )}
          </Section>

          <Section icon={Cpu} title="Trace">
            <dl>
              <KV k="Type" v={r.type} />
              <KV k="Model" v={r.model} mono />
              <KV k="Prompt version" v={r.promptVersion} mono />
              <KV k="Confidence" v={r.confidence} />
              <KV k="Escalated" v={r.escalated == null ? '—' : r.escalated ? 'Yes' : 'No'} />
              <div className="flex items-center justify-between gap-3 py-1">
                <dt className="text-ink-500 dark:text-ink-400">Correlation ID</dt>
                <dd className="flex min-w-0 items-center gap-1 font-mono text-[11px] text-ink-800 dark:text-ink-100">
                  <span className="truncate" title={r.correlationId}>{r.correlationId || '—'}</span>
                  {r.correlationId && <CopyButton text={r.correlationId} label="Copy correlation ID" />}
                </dd>
              </div>
            </dl>
          </Section>
        </div>
      )}
    </div>
  );
}
