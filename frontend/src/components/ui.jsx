/**
 * Small shared UI primitives. Kept deliberately plain: hairline borders,
 * one radius scale, no drop shadows.
 */
import { useId } from 'react';
import { Link } from 'react-router';

const BUTTON_VARIANTS = {
  primary: 'btn-gradient text-white border border-teal-dark',
  secondary: 'bg-surface text-ink border border-line-strong hover:border-ink',
  ghost: 'bg-transparent text-ink-soft border border-transparent hover:text-ink hover:bg-ink/5',
  danger: 'bg-surface text-danger border border-danger/40 hover:border-danger hover:bg-danger-tint',
};
const BUTTON_SIZES = {
  sm: 'h-8 px-3 text-sm',
  md: 'h-10 px-4 text-[0.95rem]',
  lg: 'h-12 px-6 text-base',
};

export function Button({ variant = 'primary', size = 'md', loading = false, className = '', children, disabled, ...props }) {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-md font-semibold transition-colors active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-55 ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      disabled={disabled || loading}
      {...props}
    >
      {loading && <Spinner className="h-4 w-4" />}
      {children}
    </button>
  );
}

export function ButtonLink({ to, variant = 'primary', size = 'md', className = '', children, ...props }) {
  return (
    <Link
      to={to}
      className={`inline-flex items-center justify-center gap-2 rounded-md font-semibold transition-colors active:scale-[0.97] ${BUTTON_VARIANTS[variant]} ${BUTTON_SIZES[size]} ${className}`}
      {...props}
    >
      {children}
    </Link>
  );
}

export function Spinner({ className = 'h-5 w-5' }) {
  return (
    <svg className={`animate-spin ${className}`} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="12" r="9" stroke="currentColor" strokeOpacity="0.25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}

/** Label + control + hint/error, wired up for screen readers. */
export function Field({ label, error, hint, children, className = '' }) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1.5 block text-sm font-semibold text-ink">
        {label}
      </label>
      {children({ id, 'aria-invalid': error ? true : undefined, 'aria-describedby': describedBy })}
      {error ? (
        <p id={`${id}-error`} className="mt-1.5 text-sm text-danger">{error}</p>
      ) : hint ? (
        <p id={`${id}-hint`} className="mt-1.5 text-sm text-muted">{hint}</p>
      ) : null}
    </div>
  );
}

const INPUT_CLASS =
  'block rounded-md border border-line-strong bg-surface px-3 text-ink placeholder:text-muted/70 focus:border-teal focus:outline-none focus:ring-2 focus:ring-teal/20 aria-[invalid=true]:border-danger';

/** Default width/height unless the caller passes its own w-* / h-* class. */
function inputClass(className) {
  const width = /(^|\s)w-/.test(className) ? '' : 'w-full';
  const height = /(^|\s)h-/.test(className) ? '' : 'h-10';
  return `${INPUT_CLASS} ${width} ${height} ${className}`;
}

export function TextInput({ className = '', ...props }) {
  return <input className={inputClass(className)} {...props} />;
}

export function Select({ className = '', children, ...props }) {
  return (
    <select className={`${inputClass(className)} pr-8`} {...props}>
      {children}
    </select>
  );
}

const ALERT_TONES = {
  error: 'border-danger/30 bg-danger-tint text-danger',
  success: 'border-teal/30 bg-teal-tint text-teal-dark',
  info: 'border-line bg-surface text-ink-soft',
  warning: 'border-marker/50 bg-warn-tint text-marker-ink',
};

export function TextArea({ className = '', ...props }) {
  return <textarea className={`${INPUT_CLASS} w-full py-2 ${className}`} {...props} />;
}

export function Alert({ tone = 'info', title, children, className = '' }) {
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={`rounded-md border px-4 py-3 text-sm ${ALERT_TONES[tone]} ${className}`}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-0.5' : ''}>{children}</div>}
    </div>
  );
}

const PILL_TONES = {
  COMPLETED: 'bg-teal-tint text-teal-dark',
  FAILED: 'bg-danger-tint text-danger',
  RUNNING: 'bg-marker-tint text-marker-ink',
  PENDING: 'bg-ink/5 text-ink-soft',
  active: 'bg-teal-tint text-teal-dark',
  suspended: 'bg-danger-tint text-danger',
  published: 'bg-teal-tint text-teal-dark',
  draft: 'bg-marker-tint text-marker-ink',
};

export function StatusPill({ status, children }) {
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-semibold ${PILL_TONES[status] || 'bg-ink/5 text-ink-soft'}`}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {children || status.charAt(0).toUpperCase() + status.slice(1).toLowerCase()}
    </span>
  );
}

export function RoleBadge({ role }) {
  const tone = { admin: 'border-ink text-ink', seller: 'border-agent-search text-agent-search', customer: 'border-teal text-teal' }[role];
  const label = { admin: 'Administrator', seller: 'Seller', customer: 'Customer' }[role] || role;
  return <span className={`inline-flex items-center rounded border px-2 py-0.5 text-xs font-semibold ${tone}`}>{label}</span>;
}

export function EmptyState({ title, children, action }) {
  return (
    <div className="rounded-lg border border-dashed border-line-strong px-6 py-12 text-center">
      <p className="text-lg font-semibold">{title}</p>
      {children && <div className="mx-auto mt-2 max-w-md text-muted">{children}</div>}
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export function Pagination({ page, totalPages, onChange }) {
  if (totalPages <= 1) return null;
  return (
    <nav className="flex items-center justify-between gap-3 pt-2" aria-label="Pagination">
      <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
        Previous
      </Button>
      <span className="text-sm text-muted">
        Page {page} of {totalPages}
      </span>
      <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
        Next
      </Button>
    </nav>
  );
}

export function PageHeader({ title, description, actions }) {
  return (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <h1 className="display text-3xl sm:text-4xl">{title}</h1>
        {description && <p className="mt-2 max-w-2xl text-muted">{description}</p>}
      </div>
      {actions}
    </div>
  );
}

/** Pretty-printed JSON for technical details in the monitor. */
export function JsonView({ value }) {
  if (value === null || value === undefined) return <p className="text-sm text-muted">None</p>;
  return (
    <pre className="max-h-80 overflow-auto rounded-md border border-line bg-paper p-3 font-mono text-xs leading-relaxed text-ink-soft">
      {JSON.stringify(value, null, 2)}
    </pre>
  );
}
