import { useRef } from 'react';

/** Keyboard-accessible segmented tabs (arrow keys move between tabs). */
export default function Tabs({ tabs, value, onChange, label = 'Tabs', className = '' }) {
  const refs = useRef([]);
  const onKey = (e, i) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    let n = i;
    if (e.key === 'ArrowRight') n = (i + 1) % tabs.length;
    if (e.key === 'ArrowLeft') n = (i - 1 + tabs.length) % tabs.length;
    if (e.key === 'Home') n = 0;
    if (e.key === 'End') n = tabs.length - 1;
    onChange(tabs[n].value);
    refs.current[n]?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className={`inline-flex rounded-xl bg-ink-900/[0.05] p-1 ring-1 ring-inset ring-ink-900/[0.04] dark:bg-white/[0.05] dark:ring-white/5 ${className}`}>
      {tabs.map((t, i) => {
        const active = t.value === value;
        const Icon = t.icon;
        return (
          <button
            key={t.value}
            ref={(el) => (refs.current[i] = el)}
            role="tab"
            id={`tab-${t.value}`}
            aria-selected={active}
            aria-controls={`panel-${t.value}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.value)}
            onKeyDown={(e) => onKey(e, i)}
            className={`flex min-w-0 flex-1 items-center justify-center gap-1.5 rounded-lg px-2.5 py-2 text-sm font-medium whitespace-nowrap transition-all duration-200 sm:gap-2 sm:px-4 ${
              active
                ? 'bg-white text-ink-900 shadow-[0_1px_2px_rgb(11_17_32/0.08),0_2px_8px_-2px_rgb(11_17_32/0.08)] dark:bg-ink-800 dark:text-white'
                : 'text-ink-500 hover:text-ink-800 dark:text-ink-400 dark:hover:text-ink-100'
            }`}
          >
            {Icon && <Icon className="h-4 w-4" aria-hidden />}
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
