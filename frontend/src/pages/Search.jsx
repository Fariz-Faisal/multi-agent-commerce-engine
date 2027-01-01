/**
 * Intelligent Product Search (Module 3).
 * All search state lives in the URL, so results can be shared, bookmarked and
 * re-run from the dashboard.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import { productApi } from '../api/endpoints';
import { AnnotatedQuery } from '../components/AnnotatedQuery';
import { FilterPanel } from '../components/FilterPanel';
import { ProductCard } from '../components/ProductCard';
import { AgentsWorking } from '../components/AgentsWorking';
import { Alert, EmptyState, Pagination, Select } from '../components/ui';
import { AGENTS, formatMs } from '../lib/format';

const PAGE_SIZE = 24;
const SORTS = [
  ['relevance', 'Best match'],
  ['price_asc', 'Price: low to high'],
  ['price_desc', 'Price: high to low'],
  ['name', 'Name'],
];
const EXAMPLES = ['gaming laptop under 200000 with 16gb ram', 'mobile', 'noise cancelling earbuds', '55 inch 4k tv'];

function readParams(params) {
  const list = (key) => (params.get(key) ? params.get(key).split(',').filter(Boolean) : []);
  const num = (key) => (params.get(key) && !Number.isNaN(Number(params.get(key))) ? Number(params.get(key)) : undefined);
  return {
    q: params.get('q') || '',
    mode: params.get('mode') === 'keyword' ? 'keyword' : 'smart',
    category: params.get('category') || undefined,
    minPrice: num('minPrice'),
    maxPrice: num('maxPrice'),
    brands: list('brands'),
    features: list('features'),
    inStock: params.get('inStock') === 'true' || undefined,
    sort: params.get('sort') || 'relevance',
    page: Math.max(1, num('page') || 1),
  };
}

function hasSomethingToSearch(s) {
  return Boolean(s.q || s.category || s.minPrice !== undefined || s.maxPrice !== undefined || s.brands.length || s.features.length);
}

function Understanding({ data, mode }) {
  const agents = data.execution?.agentsInvolved || [];
  const showAnnotation = data.query && (data.understood?.recognizedTerms?.length || data.understood?.requirements);
  const related = (data.expandedTerms || [])
    .flatMap((e) => e.related.filter((r) => r !== e.term))
    .filter((v, i, a) => a.indexOf(v) === i)
    .slice(0, 10);

  return (
    <section aria-label="How your search was understood" className="mb-6 space-y-3">
      {data.degraded && (
        <Alert tone="warning" title="Basic search results">
          Intelligent search is unavailable right now, so these results come from a plain database text search.
          Your request was not analysed by the agents.
        </Alert>
      )}

      {showAnnotation && (
        <div className="rounded-lg border border-line bg-surface px-5 pb-4 pt-3">
          <AnnotatedQuery query={data.query} understood={data.understood} />
          {data.queryType === 'keyword' && data.understood?.recognizedTerms?.length > 0 && (
            <p className="mt-1 text-sm text-muted">
              Keyword search: recognised words help ranking but do not exclude other products.
            </p>
          )}
          {data.queryType === 'natural' && data.understood?.requirements?.keywords?.length > 0 && (
            <p className="mt-1 text-sm text-muted">
              Also used for ranking: {data.understood.requirements.keywords.join(', ')}
            </p>
          )}
        </div>
      )}

      {data.relaxations?.length > 0 && (
        <Alert tone="warning" title="Nothing matched everything you asked for, so the search was widened">
          <ul className="mt-1 list-disc pl-5">
            {data.relaxations.map((r) => (
              <li key={r.action}>{r.description}</li>
            ))}
          </ul>
        </Alert>
      )}

      {!data.degraded && (
        <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
          <span>{mode === 'smart' && data.queryType === 'natural' ? 'Understood as a request' : 'Searched as keywords'}</span>
          {agents.length > 0 && (
            <>
              <span aria-hidden="true">by</span>
              <span className="flex flex-wrap items-center gap-1">
                {agents.map((a, i) => (
                  <span key={a} className="inline-flex items-center gap-1">
                    {i > 0 && <span aria-hidden="true" className="text-line-strong">›</span>}
                    <span className="font-medium" style={{ color: AGENTS[a]?.color }}>{AGENTS[a]?.name || a}</span>
                  </span>
                ))}
              </span>
              <span>in {formatMs(data.execution?.durationMs)}.</span>
            </>
          )}
          {related.length > 0 && <span>Related words included: {related.join(', ')}.</span>}
        </p>
      )}
    </section>
  );
}

export default function Search() {
  const [params, setParams] = useSearchParams();
  const state = useMemo(() => readParams(params), [params]);
  const [draft, setDraft] = useState(state.q);
  const [categories, setCategories] = useState([]);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const abortRef = useRef(null);
  // Every search creates an agent task on the server, so each distinct search
  // must be sent exactly once - even when React's development mode runs this
  // effect twice. lastKeyRef remembers the search already sent.
  const lastKeyRef = useRef(null);

  useEffect(() => setDraft(state.q), [state.q]);

  useEffect(() => {
    productApi.categories().then((r) => setCategories(r.data.categories)).catch(() => {});
  }, []);

  // Run the search whenever the URL changes.
  useEffect(() => {
    if (!hasSomethingToSearch(state)) {
      lastKeyRef.current = null;
      setResult(null);
      setError(null);
      return;
    }
    const key = JSON.stringify(state);
    if (lastKeyRef.current === key) return;
    lastKeyRef.current = key;

    abortRef.current?.abort(); // a newer search replaces an unfinished one
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);

    const filters = {
      category: state.category ?? null,
      minPrice: state.minPrice ?? null,
      maxPrice: state.maxPrice ?? null,
      brands: state.brands,
      features: state.features,
      inStock: Boolean(state.inStock),
    };
    const request =
      state.mode === 'keyword'
        ? productApi.keywordSearch(
            { q: state.q, category: state.category, minPrice: state.minPrice, maxPrice: state.maxPrice,
              brands: state.brands, features: state.features, inStock: state.inStock, sort: state.sort,
              page: state.page, limit: PAGE_SIZE },
            controller.signal
          )
        : productApi.naturalSearch(
            { query: state.q, mode: 'auto', filters, sort: state.sort, page: state.page, limit: PAGE_SIZE },
            controller.signal
          );

    request
      .then((res) => setResult(res.data))
      .catch((err) => {
        if (err.name === 'AbortError') return;
        setResult(null);
        setError(err);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    // No abort on cleanup: the request is replaced only by a different search.
  }, [state]);

  function update(changes, { resetPage = true } = {}) {
    const next = { ...state, ...changes };
    if (resetPage && !('page' in changes)) next.page = 1;
    const p = new URLSearchParams();
    if (next.q) p.set('q', next.q);
    if (next.mode === 'keyword') p.set('mode', 'keyword');
    if (next.category) p.set('category', next.category);
    if (next.minPrice !== undefined && next.minPrice !== '') p.set('minPrice', next.minPrice);
    if (next.maxPrice !== undefined && next.maxPrice !== '') p.set('maxPrice', next.maxPrice);
    if (next.brands?.length) p.set('brands', next.brands.join(','));
    if (next.features?.length) p.set('features', next.features.join(','));
    if (next.inStock) p.set('inStock', 'true');
    if (next.sort && next.sort !== 'relevance') p.set('sort', next.sort);
    if (next.page > 1) p.set('page', next.page);
    setParams(p);
  }

  const activeFilters =
    (state.category ? 1 : 0) + (state.minPrice !== undefined ? 1 : 0) + (state.maxPrice !== undefined ? 1 : 0) +
    state.brands.length + state.features.length + (state.inStock ? 1 : 0);
  const filterPanel = <FilterPanel filters={state} categories={categories} onChange={(c) => update(c)} />;

  return (
    <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-10">
      <form
        role="search"
        className="flex flex-col gap-3 lg:flex-row lg:items-center"
        onSubmit={(e) => {
          e.preventDefault();
          update({ q: draft.trim() });
        }}
      >
        <label htmlFor="search-input" className="sr-only">Search products</label>
        <input
          id="search-input"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          maxLength={300}
          placeholder={state.mode === 'smart' ? 'Describe what you need, e.g. gaming laptop under 200000 with 16GB RAM' : 'Keywords, e.g. wireless headphones'}
          className="h-12 w-full rounded-lg border-2 border-ink lg:flex-1 bg-surface px-4 text-base placeholder:text-muted/70 focus:border-teal focus:outline-none"
        />
        <div className="flex gap-3">
          <div role="radiogroup" aria-label="Search mode" className="flex h-12 rounded-lg border border-line-strong bg-surface p-1">
            {[
              ['smart', 'Smart'],
              ['keyword', 'Keyword'],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                role="radio"
                aria-checked={state.mode === value}
                onClick={() => update({ mode: value, q: draft.trim() })}
                className={`rounded-md px-4 text-sm font-semibold transition-colors ${
                  state.mode === value ? 'bg-ink text-white' : 'text-ink-soft hover:text-ink'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          <button type="submit" className="h-12 flex-1 rounded-lg bg-teal px-7 font-semibold text-white hover:bg-teal-dark lg:flex-none">
            Search
          </button>
        </div>
      </form>
      <p className="mt-2 text-sm text-muted">
        {state.mode === 'smart'
          ? 'Smart: the Orchestrator reads your words and decides how to handle them. Budgets and specifications are understood.'
          : 'Keyword: matches words and related terms only; budgets in the text are not interpreted.'}
      </p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <aside aria-label="Filters" className="lg:sticky lg:top-24 lg:self-start">
          <details className="rounded-lg border border-line bg-surface p-4 lg:hidden">
            <summary className="cursor-pointer font-semibold">
              Filters{activeFilters ? ` (${activeFilters})` : ''}
            </summary>
            <div className="mt-5">{filterPanel}</div>
          </details>
          <div className="hidden lg:block">{filterPanel}</div>
        </aside>

        <div aria-live="polite" aria-busy={loading}>
          {error && (
            <Alert tone="error" title={error.status === 422 ? 'Check your search' : 'The search did not complete'} className="mb-6">
              {error.details?.length ? error.details.map((d) => d.message).join(' ') : error.message}
            </Alert>
          )}

          {!hasSomethingToSearch(state) && !error && (
            <EmptyState title="Start with what you need">
              <p>Type a request above, or pick a category in the filters. For example:</p>
              <ul className="mt-4 flex flex-wrap justify-center gap-2">
                {EXAMPLES.map((ex) => (
                  <li key={ex}>
                    <button
                      onClick={() => update({ q: ex })}
                      className="rounded-full border border-line-strong bg-surface px-3 py-1 text-sm text-ink-soft hover:border-ink hover:text-ink"
                    >
                      {ex}
                    </button>
                  </li>
                ))}
              </ul>
            </EmptyState>
          )}

          {loading && !result && <AgentsWorking />}

          {result && (
            <div className={loading ? 'opacity-50 transition-opacity' : 'transition-opacity'}>
              {loading && <AgentsWorking compact />}
              <Understanding data={result} mode={state.mode} />

              <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
                <p className="font-semibold">
                  {result.total === 0 ? 'No products found' : `${result.total} product${result.total === 1 ? '' : 's'}`}
                  {result.total > PAGE_SIZE && (
                    <span className="font-normal text-muted">, showing {(result.page - 1) * PAGE_SIZE + 1} to {Math.min(result.page * PAGE_SIZE, result.total)}</span>
                  )}
                </p>
                <label className="flex items-center gap-2 whitespace-nowrap text-sm">
                  <span className="text-muted">Sort by</span>
                  <Select className="h-9 w-auto" value={state.sort} onChange={(e) => update({ sort: e.target.value })}>
                    {SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                  </Select>
                </label>
              </div>

              {result.total === 0 ? (
                <EmptyState title="No products match this search">
                  <ul className="space-y-1">
                    {(result.suggestions || []).map((s) => <li key={s}>{s}</li>)}
                  </ul>
                </EmptyState>
              ) : (
                <>
                  <ul key={`${result.taskId}-${result.page}`} className="stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
                    {result.results.map((p, i) => (
                      <li key={p.id} style={{ '--i': Math.min(i, 8) }}>
                        <ProductCard product={p} rank={state.sort === 'relevance' ? (result.page - 1) * PAGE_SIZE + i + 1 : undefined} />
                      </li>
                    ))}
                  </ul>
                  <div className="mt-8">
                    <Pagination page={result.page} totalPages={result.totalPages} onChange={(page) => { update({ page }, { resetPage: false }); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
