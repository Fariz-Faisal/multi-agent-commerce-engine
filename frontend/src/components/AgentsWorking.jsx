/**
 * Shown while a search runs: the agents of the search workflow light up in
 * turn, with placeholder cards below, so the wait shows what is happening.
 */
import { AGENTS } from '../lib/format';
import { useCycle, useDelayed } from '../lib/motion';

const FLOW = ['orchestrator', 'query_understanding', 'product_search', 'result_aggregator'];

export function AgentsWorking({ compact = false, flow = FLOW, label = 'Agents are working on your request' }) {
  const active = useCycle(flow.length, 650);
  // Quick searches finish before the loader appears, so nothing flashes
  const visible = useDelayed(true, 250);
  if (!visible) return <div role="status" aria-busy="true" className={compact ? '' : 'min-h-64'}><span className="sr-only">{label}</span></div>;
  return (
    <div role="status" aria-live="polite" className={compact ? 'mb-4' : 'py-6'}>
      <p className="flex items-center gap-2 text-sm font-semibold text-ink-soft">
        <span className="live-dot inline-block h-2 w-2 rounded-full bg-teal text-teal" aria-hidden="true" />
        {label}
      </p>
      <ol className="mt-3 flex flex-wrap items-center gap-1.5" aria-hidden="true">
        {flow.map((key, i) => {
          const agent = AGENTS[key];
          const on = i === active;
          const done = i < active;
          return (
            <li key={key} className="flex items-center gap-1.5">
              <span
                className="rounded-full border px-2.5 py-1 text-xs font-semibold transition-all duration-300"
                style={{
                  borderColor: on || done ? agent.color : 'var(--color-line)',
                  background: on ? agent.color : 'var(--color-surface)',
                  color: on ? '#fff' : done ? agent.color : 'var(--color-muted)',
                  transform: on ? 'translateY(-1px)' : 'none',
                }}
              >
                {agent.name}
              </span>
              {i < flow.length - 1 && <span className={`h-px w-4 ${done ? 'bg-ink-soft' : 'bg-line-strong'}`} />}
            </li>
          );
        })}
      </ol>
      {!compact && (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <li key={i} className="overflow-hidden rounded-lg border border-line bg-surface">
              <div className="skeleton h-24 rounded-none sm:h-28" />
              <div className="space-y-2 p-4">
                <div className="skeleton h-3 w-1/3" />
                <div className="skeleton h-4 w-3/4" />
                <div className="skeleton h-3 w-1/2" />
                <div className="skeleton mt-4 h-5 w-1/4" />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
