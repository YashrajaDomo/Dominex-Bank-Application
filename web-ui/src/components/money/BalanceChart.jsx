import { useMemo } from 'react';
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { formatDateTime, formatINR, formatINRCompact, signedAmount } from '../../lib/format';
import { useTheme } from '../../context/ThemeContext';

/**
 * Reconstructs the combined balance trajectory from recent entries:
 * walking back from today's total, each older point is total − (newer signed amounts).
 */
export function buildSeries(entries = [], currentTotal = 0) {
  const sorted = [...entries].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  let running = Number(currentTotal) || 0;
  const pts = [];
  for (const e of sorted) {
    pts.push({ t: e.createdAt, balance: running, flow: signedAmount(e) });
    running -= signedAmount(e);
  }
  if (sorted.length) pts.push({ t: sorted[sorted.length - 1].createdAt, balance: running, flow: 0, start: true });
  return pts.reverse();
}

function ChartTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="rounded-xl border border-ink-900/[0.07] bg-white px-3 py-2 text-xs shadow-lift dark:border-ink-700 dark:bg-ink-900">
      <p className="text-ink-500">{p.start ? 'Before' : ''} {formatDateTime(p.t)}</p>
      <p className="mt-0.5 font-semibold tabular-nums text-ink-900 dark:text-white">{formatINR(p.balance)}</p>
      {!p.start && (
        <p className={`tabular-nums ${p.flow < 0 ? 'text-ink-500' : 'text-brand-600'}`}>
          {p.flow < 0 ? '−' : '+'}
          {formatINR(Math.abs(p.flow))}
        </p>
      )}
    </div>
  );
}

export default function BalanceChart({ entries, total, height = 180 }) {
  const { theme } = useTheme();
  const data = useMemo(() => buildSeries(entries, total), [entries, total]);
  const stroke = '#10b981';
  const tick = theme === 'dark' ? '#8293b5' : '#8293b5';
  return (
    <div style={{ height }} role="img" aria-label="Combined balance over recent transactions">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 8, right: 4, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="balFill" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={stroke} stopOpacity={0.28} />
              <stop offset="100%" stopColor={stroke} stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis dataKey="t" hide />
          <YAxis
            width={56}
            tickFormatter={formatINRCompact}
            tick={{ fontSize: 11, fill: tick }}
            axisLine={false}
            tickLine={false}
            domain={['auto', 'auto']}
          />
          <Tooltip content={<ChartTooltip />} cursor={{ stroke: tick, strokeDasharray: 3 }} />
          <Area type="monotone" dataKey="balance" stroke={stroke} strokeWidth={2.25} fill="url(#balFill)" dot={false} activeDot={{ r: 4 }} />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
