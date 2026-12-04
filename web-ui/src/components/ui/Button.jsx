import { forwardRef } from 'react';
import { Link } from 'react-router-dom';
import Spinner from './Spinner';

const VARIANTS = {
  primary:
    'bg-ink-900 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.12),0_1px_2px_rgb(11_17_32/0.2),0_6px_16px_-6px_rgb(11_17_32/0.4)] hover:bg-ink-800 dark:bg-brand-500 dark:text-ink-950 dark:shadow-none dark:hover:bg-brand-400',
  accent:
    'bg-brand-600 text-white shadow-[inset_0_1px_0_rgb(255_255_255/0.18),0_6px_18px_-6px_rgb(5_150_105/0.55)] hover:bg-brand-700 dark:bg-brand-500 dark:text-ink-950 dark:hover:bg-brand-400',
  secondary:
    'bg-white text-ink-800 border border-ink-200/80 hover:bg-ink-50 hover:border-ink-300 shadow-[0_1px_2px_rgb(11_17_32/0.05)] dark:bg-white/[0.03] dark:text-ink-100 dark:border-white/10 dark:hover:bg-white/[0.07]',
  ghost: 'text-ink-600 hover:bg-ink-100 hover:text-ink-900 dark:text-ink-300 dark:hover:bg-ink-800 dark:hover:text-white',
  danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
  'danger-ghost': 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-500/10',
};

const SIZES = {
  sm: 'h-8 px-3 text-xs gap-1.5 rounded-lg',
  md: 'h-10 px-4 text-sm gap-2 rounded-xl',
  lg: 'h-12 px-5 text-sm gap-2 rounded-xl',
  icon: 'h-9 w-9 rounded-xl',
};

export function buttonClass({ variant = 'primary', size = 'md', block = false, className = '' } = {}) {
  return [
    'inline-flex items-center justify-center font-medium whitespace-nowrap select-none transition-[background-color,border-color,color,box-shadow,transform] duration-200 ease-out',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500',
    'disabled:cursor-not-allowed disabled:opacity-55 motion-safe:active:scale-[0.97] disabled:active:scale-100',
    VARIANTS[variant],
    SIZES[size],
    block ? 'w-full' : '',
    'group/btn',
    className,
  ].join(' ');
}

const Button = forwardRef(function Button(
  { variant, size, block, loading = false, disabled, icon: Icon, iconRight: IconRight, to, children, className, type = 'button', loadingText, ...rest },
  ref
) {
  const cls = buttonClass({ variant, size, block, className });
  const content = (
    <>
      {loading ? <Spinner /> : Icon ? <Icon className={size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'} aria-hidden /> : null}
      {loading && loadingText ? loadingText : children}
      {!loading && IconRight ? <IconRight className="h-4 w-4 transition-transform duration-200 group-hover/btn:translate-x-0.5" aria-hidden /> : null}
    </>
  );
  if (to) {
    return (
      <Link ref={ref} to={to} className={cls} {...rest}>
        {content}
      </Link>
    );
  }
  return (
    <button ref={ref} type={type} className={cls} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {content}
    </button>
  );
});

export default Button;
