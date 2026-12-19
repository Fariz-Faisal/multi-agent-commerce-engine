import { Link } from 'react-router';

export function AuthShell({ title, description, children, footer }) {
  return (
    <div className="mx-auto grid max-w-5xl gap-12 px-4 py-12 sm:px-6 sm:py-16 lg:grid-cols-[1fr_20rem]">
      <div className="max-w-md">
        <h1 className="display text-3xl sm:text-4xl">{title}</h1>
        {description && <p className="mt-3 text-ink-soft">{description}</p>}
        <div className="mt-8">{children}</div>
        {footer && <div className="mt-8 border-t border-line pt-6 text-sm text-ink-soft">{footer}</div>}
      </div>
      <aside className="hidden self-start rounded-lg border border-line bg-surface p-6 lg:block">
        <p className="font-semibold">What an account is for</p>
        <dl className="mt-4 space-y-4 text-sm">
          <div>
            <dt className="font-semibold text-teal">Customers</dt>
            <dd className="mt-0.5 text-ink-soft">Search the catalogue and see your recent searches on your dashboard.</dd>
          </div>
          <div>
            <dt className="font-semibold text-agent-search">Sellers</dt>
            <dd className="mt-0.5 text-ink-soft">The same search tools today; listing and analytics tools arrive in later modules.</dd>
          </div>
          <div>
            <dt className="font-semibold text-ink">Administrators</dt>
            <dd className="mt-0.5 text-ink-soft">Manage accounts and watch the agents work. Created by the system owner, not by sign-up.</dd>
          </div>
        </dl>
        <p className="mt-6 text-sm text-muted">
          You can also <Link to="/search" className="font-semibold text-teal hover:underline">search without an account</Link>.
        </p>
      </aside>
    </div>
  );
}
