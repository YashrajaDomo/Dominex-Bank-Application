import { useEffect, useId, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Accessible modal built on the native <dialog> element:
 * showModal() makes the rest of the page inert (focus is trapped),
 * Escape closes it and focus returns to the trigger on close.
 */
export default function Dialog({ open, onClose, title, description, children, footer, size = 'md', dismissable = true }) {
  const ref = useRef(null);
  const titleId = useId();
  const descId = useId();
  const lastFocus = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) {
      lastFocus.current = document.activeElement;
      el.showModal();
      const target = el.querySelector('[data-autofocus]') || el.querySelector('input,select,textarea,button:not([data-close])');
      target?.focus();
    } else if (!open && el.open) {
      el.close();
      lastFocus.current?.focus?.();
    }
  }, [open]);

  const width = { sm: 'max-w-sm', md: 'max-w-md', lg: 'max-w-2xl' }[size];

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      onCancel={(e) => {
        e.preventDefault();
        if (dismissable) onClose?.();
      }}
      onClick={(e) => {
        if (e.target === ref.current && dismissable) onClose?.();
      }}
      className={`m-auto w-[calc(100%-2rem)] ${width} rounded-3xl border border-ink-900/[0.06] bg-white p-0 text-ink-900 shadow-lift open:animate-scale-in dark:border-white/10 dark:bg-ink-900 dark:text-ink-100`}
    >
      {open && (
        <div className="p-6 sm:p-7">
          <div className="mb-4 flex items-start justify-between gap-4">
            <div>
              <h2 id={titleId} className="font-display text-xl font-medium text-ink-900 dark:text-white">
                {title}
              </h2>
              {description && (
                <p id={descId} className="mt-1 text-sm text-ink-500 dark:text-ink-400">
                  {description}
                </p>
              )}
            </div>
            {dismissable && (
              <button
                data-close
                onClick={onClose}
                className="-m-1 rounded-lg p-1.5 text-ink-400 hover:bg-ink-100 hover:text-ink-700 dark:hover:bg-ink-800 dark:hover:text-ink-200"
                aria-label="Close dialog"
              >
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
          {children}
          {footer && <div className="mt-6 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">{footer}</div>}
        </div>
      )}
    </dialog>
  );
}
