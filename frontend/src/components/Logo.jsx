/**
 * Brand mark: a search lens whose handle is three connected agent nodes.
 */
export function LogoMark({ className = 'h-8 w-8' }) {
  return (
    <svg className={className} viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <circle cx="13" cy="13" r="8.5" stroke="var(--color-teal)" strokeWidth="3" />
      <path d="M8.8 14.2c1.2 2 3.2 3 5.4 2.6" stroke="var(--color-marker)" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M19.5 19.5 22.5 22.5" stroke="var(--color-ink)" strokeWidth="3" strokeLinecap="round" />
      <circle cx="24.5" cy="24.5" r="2.6" fill="var(--color-ink)" />
      <circle cx="28" cy="18.5" r="1.8" fill="var(--color-ink)" />
      <circle cx="18.5" cy="28" r="1.8" fill="var(--color-ink)" />
    </svg>
  );
}

export function Logo() {
  return (
    <span className="flex items-center gap-2.5">
      <LogoMark />
      <span className="leading-none">
        <span className="display block text-lg tracking-tight">MICE</span>
        <span className="hidden text-[0.7rem] font-medium text-muted sm:block">Intelligent Commerce Platform</span>
      </span>
    </span>
  );
}
