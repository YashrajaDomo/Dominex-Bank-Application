import { Activity, Coins, Cpu, Gauge, Headset, Inbox, RefreshCw, ScrollText, Settings2, ShieldCheck } from 'lucide-react';
import PageHeader from '../../components/ui/PageHeader';
import { Card, CardHeader } from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import Badge from '../../components/ui/Badge';
import Skeleton, { SkeletonRows } from '../../components/ui/Skeleton';
import EmptyState from '../../components/ui/EmptyState';
import ErrorState from '../../components/ui/ErrorState';
import OutcomeChart from '../../components/admin/OutcomeChart';
import AuditTable from '../../components/admin/AuditTable';
import { useAsync } from '../../hooks/useAsync';
import { AI } from '../../lib/api';
import { formatDateTime, formatNumber, formatUSD, timeAgo } from '../../lib/format';
import { normalizeAudit, normalizeEscalations, normalizeMetrics } from '../../lib/normalize';

function Metric({ icon: Icon, label, value, sub }) {
  return (
    <Card className="!p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm text-ink-500 dark:text-ink-400">{label}</p>
        <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-ink-50 text-ink-500 dark:bg-ink-800 dark:text-ink-300">
          <Icon className="h-4 w-4" aria-hidden />
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight tabular-nums text-ink-900 dark:text-white">{value}</p>
      {sub && <p className="mt-0.5 text-xs text-ink-400">{sub}</p>}
    </Card>
  );
}

function flatten(obj, prefix = '') {
  if (!obj || typeof obj !== 'object') return [];
  return Object.entries(obj).flatMap(([k, v]) =>
    v && typeof v === 'object' && !Array.isArray(v) ? flatten(v, `${prefix}${k}.`) : [[`${prefix}${k}`, v]]
  );
}

function ConfigValue({ v }) {
  if (typeof v === 'boolean') return <Badge tone={v ? 'success' : 'neutral'}>{v ? 'enabled' : 'disabled'}</Badge>;
  if (Array.isArray(v)) return <span className="font-mono text-xs">{v.join(', ') || '—'}</span>;
  if (v == null || v === '') return <span className="text-ink-400">—</span>;
  return <span className="break-all font-mono text-xs">{String(v)}</span>;
}

export default function Governance() {
  const metrics = useAsync(() => AI.metrics(), []);
  const audit = useAsync(() => AI.audit(50), []);
  const esc = useAsync(() => AI.escalations(), []);
  const config = useAsync(() => AI.config(), []);

  const m = metrics.data ? normalizeMetrics(metrics.data) : null;
  const auditRows = normalizeAudit(audit.data);
  const escRows = normalizeEscalations(esc.data);
  const configRows = flatten(config.data);

  const refreshAll = () => {
    metrics.reload();
    audit.reload();
    esc.reload();
    config.reload();
  };

  return (
    <>
      <PageHeader
        eyebrow="Administration"
        title="AI governance"
        description="Usage, cost, guardrail outcomes and a full audit trail for the assistant."
        actions={<Button variant="secondary" icon={RefreshCw} onClick={refreshAll}>Refresh</Button>}
      />

      {metrics.loading ? (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-28" rounded="rounded-2xl" />)}
        </div>
      ) : metrics.error ? (
        <Card className="mb-6"><ErrorState error={metrics.error} onRetry={metrics.reload} compact title="Metrics unavailable" /></Card>
      ) : (
        <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Metric icon={Activity} label="Requests" value={formatNumber(m.requests)} sub="Total assistant calls" />
          <Metric
            icon={Cpu}
            label="Total tokens"
            value={formatNumber(m.totalTokens)}
            sub={m.promptTokens != null ? `${formatNumber(m.promptTokens)} prompt · ${formatNumber(m.completionTokens)} completion` : undefined}
          />
          <Metric icon={Gauge} label="Avg tokens / request" value={formatNumber(Math.round(m.avg))} />
          <Metric
            icon={Coins}
            label="Est. cost / 1,000 questions"
            value={m.per1000 != null ? formatUSD(m.per1000) : '—'}
            sub={m.totalCost != null ? `${formatUSD(m.totalCost)} spent so far` : undefined}
          />
        </div>
      )}

      <div className="mb-6 grid gap-6 lg:grid-cols-5">
        <Card className="lg:col-span-3">
          <CardHeader title="Guardrail outcomes" subtitle="How requests were handled" icon={ShieldCheck} />
          {metrics.loading ? (
            <Skeleton className="h-48" rounded="rounded-xl" />
          ) : !m || m.outcomes.length === 0 ? (
            <EmptyState icon={ShieldCheck} title="No requests yet" description="Outcomes appear once customers use the assistant." compact />
          ) : (
            <OutcomeChart data={[...m.outcomes].sort((a, b) => b.value - a.value)} />
          )}
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader title="Active AI configuration" subtitle="Non-secret runtime settings" icon={Settings2} />
          {config.loading ? (
            <SkeletonRows rows={4} />
          ) : config.error ? (
            <ErrorState error={config.error} onRetry={config.reload} compact />
          ) : configRows.length === 0 ? (
            <p className="text-sm text-ink-500">No configuration reported.</p>
          ) : (
            <dl className="max-h-72 divide-y divide-ink-100 overflow-y-auto pr-1 scrollbar-thin dark:divide-ink-800">
              {configRows.map(([k, v]) => (
                <div key={k} className="flex items-start justify-between gap-4 py-2 text-sm">
                  <dt className="shrink-0 text-ink-500 dark:text-ink-400">{k}</dt>
                  <dd className="min-w-0 text-right text-ink-900 dark:text-white"><ConfigValue v={v} /></dd>
                </div>
              ))}
            </dl>
          )}
        </Card>
      </div>

      <Card className="mb-6">
        <CardHeader
          title="Escalation queue"
          subtitle="Conversations handed to a human specialist"
          icon={Headset}
          action={escRows.length > 0 && <Badge tone="violet">{escRows.length} open</Badge>}
        />
        {esc.loading ? (
          <SkeletonRows rows={3} />
        ) : esc.error ? (
          <ErrorState error={esc.error} onRetry={esc.reload} compact />
        ) : escRows.length === 0 ? (
          <EmptyState icon={Inbox} title="No escalations" description="When the assistant hands off a conversation, it lands here." compact />
        ) : (
          <ul className="divide-y divide-ink-900/[0.06] dark:divide-white/[0.06]">
            {escRows.map((e) => (
              <li key={e.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-start sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-medium text-ink-900 dark:text-white">{e.user ?? 'Unknown user'}</span>
                    {e.reason && <Badge tone="violet">{String(e.reason)}</Badge>}
                    <Badge tone={/closed|resolved/i.test(e.status) ? 'success' : 'warning'} dot>{String(e.status)}</Badge>
                  </div>
                  <p className="mt-1 text-sm text-ink-600 dark:text-ink-300">{e.message || '—'}</p>
                  {e.correlationId && <p className="mt-1 font-mono text-[11px] text-ink-400">{e.correlationId}</p>}
                </div>
                <time className="shrink-0 text-xs text-ink-400" title={formatDateTime(e.time)}>{timeAgo(e.time)}</time>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <Card padded={false}>
        <div className="p-5 sm:p-6">
          <CardHeader title="Audit log" subtitle="Latest 50 assistant interactions · click a row for full detail" icon={ScrollText} className="!mb-0" />
        </div>
        {audit.loading ? (
          <div className="px-6 pb-6"><SkeletonRows rows={5} /></div>
        ) : audit.error ? (
          <ErrorState error={audit.error} onRetry={audit.reload} compact />
        ) : auditRows.length === 0 ? (
          <EmptyState icon={ScrollText} title="No audit records yet" compact />
        ) : (
          <div className="border-t border-ink-900/[0.07] dark:border-white/[0.08]">
            <AuditTable rows={auditRows} />
          </div>
        )}
      </Card>
    </>
  );
}
