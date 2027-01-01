import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { productApi } from '../api/endpoints';
import { CategoryIcon } from '../components/ProductImage';
import { AnnotatedQuery } from '../components/AnnotatedQuery';
import { Recommendations } from '../components/Recommendations';
import { useAuth } from '../context/AuthContext';
import { ButtonLink } from '../components/ui';
import { formatPKR } from '../lib/format';
import { CountUp, useCycle, useTyping } from '../lib/motion';
import { ACCENTS, categoryColor } from '../lib/palette';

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
  'sasta mobile chahiye',
];

const TYPED = [
  'black wireless headphones under 15000',
  'gaming laptop under 2 lakh with 16GB RAM',
  'sasta mobile chahiye',
  '55 inch 4k tv around 150000',
];

const DIFFERENT = [
  {
    icon: 'eye',
    title: 'You see why',
    text: 'Every result explains which of your wishes it meets, and every agent step is logged for review.',
  },
  {
    icon: 'share',
    title: 'Agents share what they learn',
    text: 'Search, recommendations and the assistant pass information to each other instead of working alone.',
  },
  {
    icon: 'chat',
    title: 'An assistant that remembers',
    text: 'Tell it your budget and brand once; it keeps them in mind and compares products side by side.',
  },
  {
    icon: 'flag',
    title: 'Made for Pakistan',
    text: 'Prices in rupees, budgets in lakh and thousand, and everyday Roman Urdu words such as "sasta".',
  },
];

const ICON_PATHS = {
  eye: 'M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Zm10 3a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  share: 'M8 12h8M12 8v8M4 6a2 2 0 1 0 4 0 2 2 0 0 0-4 0Zm12 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0ZM4 18a2 2 0 1 0 4 0 2 2 0 0 0-4 0Zm12 0a2 2 0 1 0 4 0 2 2 0 0 0-4 0Z',
  chat: 'M4 5h16v11H9l-5 4V5Zm4 5h8M8 13h5',
  flag: 'M5 21V4m0 0h11l-2 4 2 4H5',
  box: 'M3 7l9-4 9 4-9 4-9-4Zm0 0v10l9 4 9-4V7M12 11v10',
  grid: 'M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z',
  spark: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3Zm6 12 .9 2.1L21 18l-2.1.9L18 21l-.9-2.1L15 18l2.1-.9L18 15Z',
  layers: 'M12 3l9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5',
};
function Icon({ name, className = 'h-5 w-5' }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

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
  const typed = useTyping(TYPED);
  const [pipelineRun, setPipelineRun] = useState(0);
  const activeStep = useCycle(PIPELINE.length, 1100, { once: true, runKey: pipelineRun });
  const productTotal = categories.reduce((sum, c) => sum + (c.productCount || 0), 0);

  useEffect(() => {
    productApi.categories().then((res) => setCategories(res.data.categories)).catch(() => setCategories([]));
  }, []);

  function search(q) {
    const text = q.trim();
    navigate(text ? `/search?q=${encodeURIComponent(text)}` : '/search');
  }

  return (
    <>
      <div className="hero-glow">
      <section className="mx-auto max-w-7xl px-4 pb-16 pt-14 sm:px-6 sm:pt-20">
        <div className="fade-up max-w-4xl">
          <p className="mb-5 inline-flex items-center gap-2 rounded-full border border-teal/20 bg-surface/80 px-3 py-1 text-sm font-semibold text-teal-dark">
            <span className="inline-block h-2 w-2 rounded-full bg-teal" aria-hidden="true" />
            10 specialised AI agents, one platform
          </p>
          <h1 className="display text-4xl sm:text-6xl">
            Ask for it the way you would ask a <span className="text-gradient">shopkeeper.</span>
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
              placeholder={`e.g. ${typed}`}
              className="h-14 w-full rounded-lg sm:flex-1 border-2 border-ink bg-surface px-4 text-lg placeholder:text-muted/70 focus:border-teal focus:outline-none"
              maxLength={300}
            />
            <button type="submit" className="btn-gradient h-14 rounded-lg px-8 text-lg font-semibold text-white">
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
            <ul className="stagger mt-3 flex flex-wrap gap-2">
              {EXAMPLES.map((ex, i) => {
                const a = ACCENTS[i % ACCENTS.length];
                return (
                <li key={ex} style={{ '--i': i + 4 }}>
                  <button
                    onClick={() => search(ex)}
                    className="rounded-full border px-3.5 py-1.5 text-sm font-medium transition duration-200 hover:-translate-y-0.5 hover:shadow-md"
                    style={{ background: a.tint, color: a.ink, borderColor: `${a.solid}55` }}
                  >
                    {ex}
                  </button>
                </li>
                );
              })}
            </ul>
          </div>
        </div>
      </section>

      <section className="mx-auto max-w-7xl px-4 pb-14 sm:px-6" aria-label="Platform in numbers">
        <dl className="stagger grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Products in the catalogue', productTotal, 'box'],
            ['Categories', categories.length, 'grid'],
            ['Specialised AI agents', 10, 'spark'],
            ['Connected modules', 12, 'layers'],
          ].map(([label, value, icon], i) => {
            const a = ACCENTS[i];
            return (
            <div key={label} className="lift flex items-center gap-4 rounded-xl border bg-surface px-5 py-4" style={{ '--i': i, borderColor: `${a.solid}40` }}>
              <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg" style={{ background: a.tint, color: a.ink }}>
                <Icon name={icon} className="h-6 w-6" />
              </span>
              <div>
                <dd className="display-narrow text-3xl font-bold tabular-nums" style={{ color: a.ink }}>
                  {value ? <CountUp key={value} value={value} /> : '...'}
                </dd>
                <dt className="text-sm text-muted">{label}</dt>
              </div>
            </div>
            );
          })}
        </dl>
      </section>
      </div>

      <section className="border-t border-line bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
          <h2 className="display text-2xl sm:text-3xl">What makes MICE different</h2>
          <ul className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {DIFFERENT.map((d, i) => {
              const a = ACCENTS[i];
              return (
              <li key={d.title} className="lift group relative overflow-hidden rounded-xl border border-line bg-paper p-5">
                <span className="absolute inset-x-0 top-0 h-1 origin-left scale-x-0 transition-transform duration-300 group-hover:scale-x-100" style={{ background: a.solid }} aria-hidden="true" />
                <span className="flex h-11 w-11 items-center justify-center rounded-lg transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110" style={{ background: a.tint, color: a.ink }}>
                  <Icon name={d.icon} className="h-6 w-6" />
                </span>
                <h3 className="mt-4 font-semibold">{d.title}</h3>
                <p className="mt-1 text-sm text-ink-soft">{d.text}</p>
              </li>
              );
            })}
          </ul>
        </div>
      </section>

      <section className="border-y border-line bg-surface">
        <div className="mx-auto max-w-7xl px-4 py-14 sm:px-6">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2 className="display text-2xl sm:text-3xl">Browse by category</h2>
            <Link to="/search" className="text-sm font-semibold text-teal hover:underline">Open full search</Link>
          </div>
          <ul className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {categories.map((c) => {
              const col = categoryColor(c.slug);
              return (
              <li key={c.slug} className="min-w-0">
                <Link
                  to={`/search?category=${c.slug}`}
                  className="lift group flex h-full items-center gap-3 rounded-xl border p-3 sm:gap-4 sm:p-4"
                  style={{ background: `linear-gradient(135deg, ${col.tint} 0%, #ffffff 80%)`, borderColor: `${col.solid}40` }}
                >
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white/80 transition-transform duration-300 group-hover:-rotate-6 group-hover:scale-110 sm:h-14 sm:w-14">
                    <CategoryIcon slug={c.slug} className="h-7 w-7 sm:h-9 sm:w-9" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words font-semibold" style={{ color: col.ink }}>{c.name}</span>
                    <span className="block text-sm text-muted">
                      {c.productCount} products{c.minPrice ? `, from ${formatPKR(c.minPrice)}` : ''}
                    </span>
                  </span>
                  <span className="hidden text-lg opacity-0 transition sm:inline duration-300 group-hover:translate-x-1 group-hover:opacity-100" style={{ color: col.ink }} aria-hidden="true">→</span>
                </Link>
              </li>
              );
            })}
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
            <button
              type="button"
              onClick={() => setPipelineRun((n) => n + 1)}
              disabled={activeStep < PIPELINE.length}
              className="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg border border-line-strong bg-surface px-4 text-sm font-semibold text-ink-soft transition-colors duration-200 hover:border-teal hover:text-teal disabled:opacity-50"
            >
              <svg viewBox="0 0 20 20" className="h-4 w-4" fill="currentColor" aria-hidden="true"><path d="M6.3 3.2A1 1 0 0 0 4.8 4v12a1 1 0 0 0 1.5.9l10-6a1 1 0 0 0 0-1.8l-10-6Z" /></svg>
              {activeStep < PIPELINE.length ? 'Agents are working' : 'Replay the agent flow'}
            </button>
            {user?.role === 'admin' && (
              <ButtonLink to="/admin/agents" variant="secondary" className="ml-3 mt-6">Open the Agent Monitor</ButtonLink>
            )}
          </div>

          <ol className="relative space-y-0">
            {PIPELINE.map((step, i) => {
              const on = i === activeStep;
              return (
              <li key={step.name} className="relative grid grid-cols-[2.5rem_1fr] gap-4 pb-8 last:pb-0">
                {i < PIPELINE.length - 1 && (
                  <span className="absolute left-[1.2rem] top-10 h-[calc(100%-2.5rem)] w-px bg-line-strong" aria-hidden="true" />
                )}
                <span
                  className={`relative flex h-10 w-10 items-center justify-center rounded-full border-2 text-sm font-bold transition-all duration-500 ${on ? 'scale-110' : ''}`}
                  style={{ borderColor: step.color, color: on ? '#fff' : step.color, background: on ? step.color : 'var(--color-surface)' }}
                >
                  {i + 1}
                </span>
                <div className={`rounded-md pt-1.5 transition-opacity duration-500 ${on || activeStep >= PIPELINE.length ? 'opacity-100' : 'opacity-70'}`}>
                  <h3 className="font-semibold">
                    {step.name}
                    {on && <span className="ml-2 text-xs font-semibold" style={{ color: step.color }}>working</span>}
                  </h3>
                  <p className="mt-1 max-w-xl text-ink-soft">{step.text}</p>
                  <p className="mt-1 text-sm text-muted">{step.how}</p>
                </div>
              </li>
              );
            })}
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
