export default function EmptyState({ icon: Icon, title, description, action, className = '', compact = false }) {
  return (
    <div className={`flex flex-col items-center justify-center text-center ${compact ? 'py-8' : 'py-14'} px-4 ${className}`}>
      {Icon && (
        <span className="relative mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-b from-white to-ink-50 text-ink-400 shadow-soft ring-1 ring-ink-900/[0.06] dark:from-white/10 dark:to-white/[0.03] dark:text-ink-300 dark:ring-white/10">
          <Icon className="h-6 w-6" aria-hidden />
        </span>
      )}
      <h3 className="font-display text-lg font-medium text-ink-900 dark:text-white">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-500 dark:text-ink-400">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
