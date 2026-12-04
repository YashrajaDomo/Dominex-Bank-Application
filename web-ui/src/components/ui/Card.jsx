export function Card({ as: Tag = 'div', className = '', padded = true, children, ...rest }) {
  return (
    <Tag
      className={`min-w-0 rounded-2xl border border-ink-900/[0.06] bg-white shadow-soft dark:border-white/[0.07] dark:bg-ink-900/80 dark:shadow-none ${padded ? 'p-5 sm:p-6' : ''} ${className}`}
      {...rest}
    >
      {children}
    </Tag>
  );
}

export function CardHeader({ title, subtitle, action, icon: Icon, className = '' }) {
  return (
    <div className={`mb-4 flex items-start justify-between gap-3 ${className}`}>
      <div className="flex min-w-0 items-start gap-3">
        {Icon && (
          <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-b from-ink-50 to-ink-100 text-ink-600 ring-1 ring-ink-900/5 dark:from-white/10 dark:to-white/5 dark:text-ink-200 dark:ring-white/10">
            <Icon className="h-[18px] w-[18px]" aria-hidden />
          </span>
        )}
        <div className="min-w-0">
          <h2 className="text-[15px] font-semibold tracking-tight text-ink-900 dark:text-white">{title}</h2>
          {subtitle && <p className="mt-0.5 text-sm text-ink-500 dark:text-ink-400">{subtitle}</p>}
        </div>
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export default Card;
