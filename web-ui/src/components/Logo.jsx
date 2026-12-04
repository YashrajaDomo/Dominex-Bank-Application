/** Kestrel mark: a stylised falcon wing in flight over a rounded tile. */
export function LogoMark({ className = 'h-9 w-9', inverted = false }) {
  return (
    <svg viewBox="0 0 64 64" className={className} role="img" aria-label="Kestrel Bank">
      <defs>
        <linearGradient id="kb-wing" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#34d399" />
          <stop offset="1" stopColor="#059669" />
        </linearGradient>
      </defs>
      <rect width="64" height="64" rx="16" fill={inverted ? '#ffffff' : '#151d31'} />
      <path d="M12 41c9-1.5 15.5-8 19.5-19.5C34.5 29 40 33.5 52 34c-10 3-16.5 8.5-20 17-3-6.5-9.5-9.5-20-10z" fill="url(#kb-wing)" />
      <path d="M31.5 21.5c1.8-3.4 4.7-5.5 8.5-5.8-1.7 1.5-2.6 3.5-2.8 6-1.8-.6-3.7-.6-5.7-.2z" fill={inverted ? '#151d31' : '#ffffff'} opacity="0.9" />
      <circle cx="36.4" cy="26.6" r="1.8" fill={inverted ? '#ffffff' : '#151d31'} />
    </svg>
  );
}

export default function Logo({ className = '', inverted = false, size = 'h-9 w-9' }) {
  return (
    <span className={`inline-flex items-center gap-2.5 ${className}`}>
      <LogoMark className={size} inverted={inverted} />
      <span className={`text-[17px] font-semibold tracking-tight ${inverted ? 'text-white' : 'text-ink-900 dark:text-white'}`}>
        Kestrel<span className="font-normal text-brand-500"> Bank</span>
      </span>
    </span>
  );
}
