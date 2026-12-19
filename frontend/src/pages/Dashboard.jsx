import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { userApi } from '../api/endpoints';
import { useAuth } from '../context/AuthContext';
import { Alert, ButtonLink, EmptyState, RoleBadge, Spinner, StatusPill } from '../components/ui';
import { Recommendations } from '../components/Recommendations';
import { formatDate, formatMs, timeAgo } from '../lib/format';

function RoleSection({ role }) {
  if (role === 'admin') {
    return (
      <section className="rounded-lg border border-line bg-surface p-6">
        <h2 className="text-lg font-semibold">Administration</h2>
        <p className="mt-1 text-ink-soft">Watch tasks move through the agents, or manage who can use the platform.</p>
        <div className="mt-5 flex flex-wrap gap-3">
          <ButtonLink to="/admin/agents">Agent Monitor</ButtonLink>
          <ButtonLink to="/admin/users" variant="secondary">Manage users</ButtonLink>
        </div>
      </section>
    );
  }
  if (role === 'seller') {
    return (
      <section className="rounded-lg border border-line bg-surface p-6">
        <h2 className="text-lg font-semibold">Seller account</h2>
        <p className="mt-1 text-ink-soft">
          Add products, keep prices and stock up to date, and publish them to the catalogue.
        </p>
        <div className="mt-5 flex flex-wrap gap-3">
          <ButtonLink to="/seller/products">My products</ButtonLink>
          <ButtonLink to="/seller/products/new" variant="secondary">Add a product</ButtonLink>
        </div>
      </section>
    );
  }
  return null;
}

export default function Dashboard() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    userApi.dashboard().then((r) => setData(r.data)).catch((e) => setError(e.message));
  }, []);

  const firstName = user.fullName.split(' ')[0];

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="display text-3xl sm:text-4xl">Hello, {firstName}</h1>
        <RoleBadge role={user.role} />
      </div>
      <p className="mt-2 text-ink-soft">{user.email}</p>

      <form
        role="search"
        className="mt-8 flex max-w-3xl flex-col gap-3 sm:flex-row"
        onSubmit={(e) => {
          e.preventDefault();
          if (query.trim()) navigate(`/search?q=${encodeURIComponent(query.trim())}`);
        }}
      >
        <label htmlFor="dash-search" className="sr-only">Search products</label>
        <input
          id="dash-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="What are you looking for today?"
          className="h-12 w-full rounded-lg sm:flex-1 border-2 border-ink bg-surface px-4 placeholder:text-muted/70 focus:border-teal focus:outline-none"
        />
        <button className="h-12 rounded-lg bg-teal px-7 font-semibold text-white hover:bg-teal-dark">Search</button>
      </form>

      {error && <Alert tone="error" className="mt-8">{error}</Alert>}
      {!data && !error && (
        <div className="mt-12 flex justify-center text-muted" role="status"><Spinner /></div>
      )}

      {data && (
        <div className="mt-12 grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <section aria-labelledby="recent-heading">
            <div className="flex items-baseline justify-between gap-4">
              <h2 id="recent-heading" className="text-xl font-semibold">Your recent searches</h2>
              <span className="text-sm text-muted">
                {data.activity.totalSearches} in total, {data.activity.searchesThisWeek} this week
              </span>
            </div>
            {data.recentSearches.length === 0 ? (
              <div className="mt-4">
                <EmptyState title="No searches yet" action={<ButtonLink to="/search">Start searching</ButtonLink>}>
                  Searches you make while logged in are listed here so you can run them again.
                </EmptyState>
              </div>
            ) : (
              <ul className="mt-4 divide-y divide-line rounded-lg border border-line bg-surface">
                {data.recentSearches.map((s) => (
                  <li key={s.taskId}>
                    <Link
                      to={`/search?q=${encodeURIComponent(s.query === '(filters only)' ? '' : s.query)}${s.mode === 'keyword' ? '&mode=keyword' : ''}`}
                      className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3.5 hover:bg-paper"
                    >
                      <span className="min-w-0 flex-1 font-medium">{s.query}</span>
                      <span className="text-sm text-muted">
                        {s.status === 'COMPLETED' ? `${s.totalResults ?? 0} results` : <StatusPill status={s.status} />}
                      </span>
                      <span className="w-24 text-right text-sm text-muted">{timeAgo(s.createdAt)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <div className="space-y-6">
            <section className="rounded-lg border border-line bg-surface p-6">
              <h2 className="text-lg font-semibold">Account</h2>
              <dl className="mt-4 space-y-3 text-sm">
                <div className="flex justify-between gap-4"><dt className="text-muted">Member since</dt><dd>{formatDate(data.activity.memberSince)}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-muted">Last login</dt><dd>{timeAgo(data.activity.lastLoginAt)}</dd></div>
                <div className="flex justify-between gap-4"><dt className="text-muted">Phone</dt><dd>{data.user.phone || 'Not added'}</dd></div>
                {data.recentSearches[0]?.durationMs != null && (
                  <div className="flex justify-between gap-4"><dt className="text-muted">Last search took</dt><dd>{formatMs(data.recentSearches[0].durationMs)}</dd></div>
                )}
              </dl>
              <ButtonLink to="/profile" variant="secondary" size="sm" className="mt-5">Edit profile</ButtonLink>
            </section>
            <RoleSection role={user.role} />
          </div>
        </div>
      )}
      {data && <Recommendations className="mt-14" manage />}
    </div>
  );
}
