export default function EmptyState({ icon: Icon, title, description, action, className = '', compact = false }) {
  return (
    <div className={`flex flex-col items-center justify-center text-center ${compact ? 'py-8' : 'py-14'} px-4 ${className}`}>
      {Icon && (
        <span className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-ink-50 text-ink-400 ring-1 ring-ink-100 dark:bg-ink-800 dark:text-ink-400 dark:ring-ink-700">
          <Icon className="h-6 w-6" aria-hidden />
        </span>
      )}
      <h3 className="text-sm font-semibold text-ink-900 dark:text-white">{title}</h3>
      {description && <p className="mt-1 max-w-sm text-sm text-ink-500 dark:text-ink-400">{description}</p>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}
