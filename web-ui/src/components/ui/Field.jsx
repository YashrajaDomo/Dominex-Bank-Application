import { forwardRef, useId, useState } from 'react';
import { ChevronDown, Eye, EyeOff } from 'lucide-react';

const base =
  'block w-full rounded-xl border bg-white px-3.5 text-sm text-ink-900 placeholder:text-ink-400 shadow-[0_1px_2px_rgb(11_17_32/0.04)] transition-[border-color,box-shadow,background-color] duration-200 ' +
  'focus:outline-none focus:ring-4 disabled:cursor-not-allowed disabled:bg-ink-50 disabled:text-ink-400 ' +
  'dark:bg-white/[0.03] dark:text-white dark:placeholder:text-ink-500 dark:disabled:bg-ink-850';

const tone = (error) =>
  error
    ? 'border-red-400 focus:border-red-500 focus:ring-red-500/15 dark:border-red-500/70'
    : 'border-ink-200/90 hover:border-ink-300 focus:border-brand-500 focus:ring-brand-500/15 dark:border-white/10 dark:hover:border-white/20 dark:focus:border-brand-500';

function FieldShell({ id, label, hint, error, optional, children, className = '' }) {
  return (
    <div className={className}>
      {label && (
        <label htmlFor={id} className="mb-1.5 flex items-center justify-between text-sm font-medium text-ink-700 dark:text-ink-200">
          <span>{label}</span>
          {optional && <span className="text-xs font-normal text-ink-400">Optional</span>}
        </label>
      )}
      {children}
      {error ? (
        <p id={`${id}-err`} className="mt-1.5 animate-fade-in text-xs font-medium text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-xs text-ink-500 dark:text-ink-400">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

function describedBy(id, error, hint) {
  return error ? `${id}-err` : hint ? `${id}-hint` : undefined;
}

export const Input = forwardRef(function Input(
  { label, hint, error, optional, className, inputClassName = '', prefix, suffix, id: idProp, type = 'text', ...rest },
  ref
) {
  const auto = useId();
  const id = idProp || auto;
  const [show, setShow] = useState(false);
  const isPassword = type === 'password';
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} optional={optional} className={className}>
      <div className="relative">
        {prefix && (
          <span className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3.5 text-sm text-ink-500 dark:text-ink-400">
            {prefix}
          </span>
        )}
        <input
          ref={ref}
          id={id}
          type={isPassword && show ? 'text' : type}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={`${base} ${tone(error)} h-11 ${prefix ? 'pl-8' : ''} ${isPassword || suffix ? 'pr-11' : ''} ${inputClassName}`}
          {...rest}
        />
        {isPassword && (
          <button
            type="button"
            onClick={() => setShow((s) => !s)}
            className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-r-xl text-ink-400 hover:text-ink-700 dark:hover:text-ink-200"
            aria-label={show ? 'Hide password' : 'Show password'}
            aria-pressed={show}
          >
            {show ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          </button>
        )}
        {!isPassword && suffix && <span className="absolute inset-y-0 right-0 flex items-center pr-3">{suffix}</span>}
      </div>
    </FieldShell>
  );
});

export const Textarea = forwardRef(function Textarea({ label, hint, error, optional, className, id: idProp, ...rest }, ref) {
  const auto = useId();
  const id = idProp || auto;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} optional={optional} className={className}>
      <textarea
        ref={ref}
        id={id}
        aria-invalid={!!error || undefined}
        aria-describedby={describedBy(id, error, hint)}
        className={`${base} ${tone(error)} min-h-[88px] py-2.5`}
        {...rest}
      />
    </FieldShell>
  );
});

export const Select = forwardRef(function Select(
  { label, hint, error, optional, className, id: idProp, children, placeholder, ...rest },
  ref
) {
  const auto = useId();
  const id = idProp || auto;
  return (
    <FieldShell id={id} label={label} hint={hint} error={error} optional={optional} className={className}>
      <div className="relative">
        <select
          ref={ref}
          id={id}
          aria-invalid={!!error || undefined}
          aria-describedby={describedBy(id, error, hint)}
          className={`${base} ${tone(error)} h-11 appearance-none pr-10`}
          {...rest}
        >
          {placeholder && (
            <option value="" disabled>
              {placeholder}
            </option>
          )}
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-400" aria-hidden />
      </div>
    </FieldShell>
  );
});
