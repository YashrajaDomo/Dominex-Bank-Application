import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatNumber } from '../../lib/format';

const COLORS = {
  allowed: '#10b981',
  not_found: '#8293b5',
  refused_scope: '#f59e0b',
  refused_action: '#fbbf24',
  blocked_injection: '#ef4444',
  content_filtered: '#f87171',
  escalated: '#8b5cf6',
};

function Tip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-lg border border-ink-900/[0.07] bg-white px-3 py-2 text-xs shadow-lift dark:border-ink-700 dark:bg-ink-900">
      <p className="font-mono text-ink-500">{p.key}</p>
      <p className="font-semibold tabular-nums text-ink-900 dark:text-white">{formatNumber(p.value)} requests</p>
    </div>
  );
}

export default function OutcomeChart({ data }) {
  const height = Math.max(160, data.length * 40);
  return (
    <div style={{ height }} role="img" aria-label="Requests by guardrail outcome">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 0, right: 24, bottom: 0, left: 0 }}>
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis type="category" dataKey="key" width={130} tick={{ fontSize: 12, fill: '#8293b5' }} axisLine={false} tickLine={false} />
          <Tooltip content={<Tip />} cursor={{ fill: 'rgba(130,147,181,0.08)' }} />
          <Bar dataKey="value" radius={[0, 6, 6, 0]} barSize={18} label={{ position: 'right', fontSize: 11, fill: '#8293b5' }}>
            {data.map((d) => (
              <Cell key={d.key} fill={COLORS[d.key] || '#5b6d93'} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
