import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { productApi } from '../api/endpoints';
import { CategoryIcon } from '../components/ProductImage';
import { AnnotatedQuery } from '../components/AnnotatedQuery';
import { Recommendations } from '../components/Recommendations';
import { useAuth } from '../context/AuthContext';
import { ButtonLink } from '../components/ui';
import { formatPKR } from '../lib/format';

const HERO_EXAMPLE = [
  { text: 'Show me ' },
  { text: 'gaming', label: 'gaming' },
  { text: ' ' },
  { text: 'laptops', label: 'Laptops' },
  { text: ' ' },
  { text: 'under 200,000', label: 'up to Rs 200,000' },
  { text: ' with ' },
  { text: '16GB RAM', label: 'RAM 16GB or more' },
];

const EXAMPLES = [
  'black wireless headphones under 15000 with good battery life',
  'samsung phone between 50k and 1.5 lakh',
  '55 inch 4k tv around 150000',
  'cheap earbuds with anc',
  'smartwatch with 10 days battery and gps',
];

const PIPELINE = [
  {
    name: 'Orchestrator',
    color: 'var(--color-agent-orchestrator)',
    text: 'Reads your request, decides whether it is a sentence or a few keywords, and sends it to the right agents.',
    how: 'Rule-based routing in a LangGraph workflow',
  },
  {
    name: 'Query Understanding Agent',
    color: 'var(--color-agent-query)',
    text: 'Turns a sentence into requirements: category, budget, specifications, brand, colour and features.',
    how: 'Rule-based language parsing',
  },
  {
    name: 'Product Search Agent',
    color: 'var(--color-agent-search)',
    text: 'Adds related words (mobile also means smartphone), filters the catalogue and ranks every match.',
    how: 'PostgreSQL search with TF-IDF ranking (scikit-learn)',
  },
  {
    name: 'Query Relaxation Agent',
    color: 'var(--color-agent-relax)',
    text: 'Only when almost nothing matches: widens the budget or brand step by step, and tells you what changed.',
    how: 'Rule-based, runs only when needed',
  },
  {
    name: 'Result Aggregator',
    color: 'var(--color-agent-aggregator)',
    text: 'Combines every agent’s work into one answer, with the reason each product was chosen.',
    how: 'Combines agent outputs',
  },
];

export default function Home() {
  const navigate = useNavigate();
  const { user } = useAuth();
  const [query, setQuery] = useState('');
  const [categories, setCategories] = useState([]);

  useEffect(() => {
    productApi.categories().then((res) => setCategories(res.data.categories)).catch(() => setCategories([]));
  }, []);

  function search(q) {
    const text = q.trim();
    navigate(text ? `/search?q=${encodeURIComponent(text)}` : '/search');
  }

  return (
    <>
      <section className="mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
        <div className="max-w-4xl">
          <h1 className="display text-4xl sm:text-6xl">
            Ask for it the way you would ask a shopkeeper.
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-ink-soft">
            Write what you need in plain words, with your budget and the specifications that matter.
            A team of specialised agents works out what you meant and finds the products that fit.
          </p>

          <form
            role="search"
            className="mt-9 flex flex-col gap-3 sm:flex-row"
            onSubmit={(e) => {
              e.preventDefault();
              search(query);
            }}
          >
            <label htmlFor="hero-search" className="sr-only">Describe what you are looking for</label>
            <input
              id="hero-search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="e.g. black wireless headphones under 15000"
              className="h-14 w-full rounded-lg sm:flex-1 border-2 border-ink bg-surface px-4 text-lg placeholder:text-muted/70 focus:border-teal focus:outline-none"
              maxLength={300}
            />
            <button type="submit" className="h-14 rounded-lg bg-teal px-8 text-lg font-semibold text-white hover:bg-teal-dark">
              Search
            </button>
          </form>

          <div className="mt-12 border-l-2 border-marker pl-5">
            <p className="text-sm font-semibold text-muted">What the agents understand from a request</p>
            <div className="mt-2">
              <AnnotatedQuery segments={HERO_EXAMPLE} size="lg" animate />
            </div>
          </div>

          <div className="mt-10">
            <p className="text-sm font-semibold text-ink-soft">Try one of these</p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <li key={ex}>
                  <button
                    onClick={() => search(ex)}
                    className="rounded-full border border-line-strong bg-surface px-3.5 py-1.5 text-sm text-ink-soft hover:border-ink hover:text-ink"
                  >
                    {ex}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        </div>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="display text-2xl sm:text-3xl">Browse by category</h2>
            <Link to="/search" className="text-sm font-semibold text-teal hover:underline">Open full search</Link>
          </div>
          <ul className="mt-8 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-4">
            {categories.map((c) => (
              <li key={c.slug} className="bg-surface">
                <Link to={`/search?category=${c.slug}`} className="flex h-full items-center gap-4 p-5 hover:bg-paper">
                  <CategoryIcon slug={c.slug} className="h-11 w-11 shrink-0" />
                  <span>
                    <span className="block font-semibold">{c.name}</span>
                    <span className="block text-sm text-muted">
                      {c.productCount} products{c.minPrice ? `, from ${formatPKR(c.minPrice)}` : ''}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      <Recommendations key={user?.id || 'guest'} className="mx-auto max-w-7xl px-4 pt-14 sm:px-6" />

      <section className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
        <div className="grid gap-12 lg:grid-cols-[minmax(0,22rem)_1fr]">
          <div>
            <h2 className="display text-2xl sm:text-3xl">What happens when you search</h2>
            <p className="mt-4 text-ink-soft">
              Every search is a task handed between specialised agents. Each one does a single job and passes
              what it learned to the next.
            </p>
            <p className="mt-4 text-sm text-muted">
              Nothing is generated: every product you see comes from the catalogue database, and every step is
              logged so administrators can inspect it.
            </p>
            {user?.role === 'admin' && (
              <ButtonLink to="/admin/agents" variant="secondary" className="mt-6">Open the Agent Monitor</ButtonLink>
            )}
          </div>

          <ol className="relative space-y-0">
            {PIPELINE.map((step, i) => (
              <li key={step.name} className="relative grid grid-cols-[2.5rem_1fr] gap-4 pb-8 last:pb-0">
                {i < PIPELINE.length - 1 && (
                  <span className="absolute left-[1.2rem] top-10 h-[calc(100%-2.5rem)] w-px bg-line-strong" aria-hidden="true" />
                )}
                <span
                  className="flex h-10 w-10 items-center justify-center rounded-full border-2 bg-surface text-sm font-bold"
                  style={{ borderColor: step.color, color: step.color }}
                >
                  {i + 1}
                </span>
                <div className="pt-1.5">
                  <h3 className="font-semibold">{step.name}</h3>
                  <p className="mt-1 max-w-xl text-ink-soft">{step.text}</p>
                  <p className="mt-1 text-sm text-muted">{step.how}</p>
                </div>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {!user && (
        <section className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="flex flex-col items-start justify-between gap-5 rounded-lg border border-line bg-surface p-8 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-xl font-semibold">Keep your search history</h2>
              <p className="mt-1 text-ink-soft">With an account, your recent searches appear on your dashboard.</p>
            </div>
            <div className="flex gap-3">
              <ButtonLink to="/register">Create account</ButtonLink>
              <ButtonLink to="/login" variant="secondary">Log in</ButtonLink>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
