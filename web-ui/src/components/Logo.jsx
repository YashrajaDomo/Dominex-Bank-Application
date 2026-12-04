import { useId } from 'react';

/** Dominex mark: a geometric "D" monogram with an accent bar, on a rounded tile. */
export function LogoMark({ className = 'h-9 w-9', inverted = false }) {
  const tile = inverted ? '#ffffff' : '#151d31';
  // Unique per instance: a shared id breaks when the first copy sits in a hidden (display:none) subtree.
  const gid = `dx-mark-${useId().replace(/:/g, '')}`;
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="Dominex Bank">
      <defs>
        <linearGradient id={gid} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="1" stopColor="#059669" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={tile} />
      <path fillRule="evenodd" fill={`url(#${gid})`} d="M18 15h13.5C41.2 15 49 22.6 49 32s-7.8 17-17.5 17H18V15zm8 7.5v19h5.3c5.4 0 9.7-4.2 9.7-9.5s-4.3-9.5-9.7-9.5H26z" />
      <rect x="11" y="29" width="11" height="6" rx="3" fill={inverted ? '#151d31' : '#ffffff'} />
    </svg>
  );
}

export default function Logo({ className = '', inverted = false, size = 'h-9 w-9' }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className={size} inverted={inverted} />
      <span className={`font-display text-[20px] font-semibold leading-none ${inverted ? 'text-white' : 'text-ink-900 dark:text-white'}`}>
        Dominex<span className="ml-1.5 align-middle font-sans text-[10px] font-semibold uppercase tracking-[0.2em] text-gold-500 dark:text-gold-400">Bank</span>
      </span>
    </span>
  );
}
