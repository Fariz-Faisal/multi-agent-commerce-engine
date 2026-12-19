/**
 * The product-search LangGraph workflow, drawn as SVG.
 * Given a task's steps, the path the task actually took is highlighted:
 * which branch the Orchestrator chose, whether relaxation looped, and which
 * agent failed (if any).
 */
import { AGENTS } from '../lib/format';

const W = 156;
const H = 46;
const END_X = 1082;
const NODES = {
  orchestrator: { x: 168, y: 160, label: 'Orchestrator', agent: 'orchestrator' },
  query_understanding: { x: 372, y: 62, label: 'Query Understanding', agent: 'query_understanding' },
  product_search: { x: 572, y: 160, label: 'Product Search', agent: 'product_search' },
  evaluate_results: { x: 776, y: 160, label: 'Result review', agent: 'orchestrator' },
  query_relaxation: { x: 674, y: 268, label: 'Query Relaxation', agent: 'query_relaxation' },
  result_aggregator: { x: 980, y: 160, label: 'Result Aggregator', agent: 'result_aggregator' },
};

/** Work out the path from a task's execution steps. */
export function pathFromSteps(steps = []) {
  const agentsRun = new Set(steps.filter((s) => s.agentKey).map((s) => s.agentKey));
  const failed = steps.find((s) => s.eventType === 'AGENT_FAILED')?.agentKey || null;
  const reviews = steps.filter((s) => s.agentKey === 'orchestrator' && s.eventType === 'ROUTED').length;
  const natural = agentsRun.has('query_understanding');
  return {
    started: steps.length > 0,
    natural,
    keyword: agentsRun.has('product_search') && !natural,
    relaxed: agentsRun.has('query_relaxation'),
    relaxRounds: steps.filter((s) => s.agentKey === 'query_relaxation').length,
    reviewed: reviews >= 2,
    combined: steps.some((s) => s.eventType === 'RESULT_COMBINED'),
    agentsRun,
    failed,
  };
}

function edgeStyle(active) {
  return active
    ? { stroke: 'var(--color-teal)', strokeWidth: 2.5, markerEnd: 'url(#arrow-active)' }
    : { stroke: 'var(--color-line-strong)', strokeWidth: 1.5, strokeDasharray: '4 4', markerEnd: 'url(#arrow)' };
}

function Node({ id, node, path }) {
  const meta = AGENTS[node.agent];
  const ran =
    path?.started &&
    (id === 'evaluate_results' ? path.reviewed : id === 'orchestrator' ? path.started : path.agentsRun.has(id) || (id === 'result_aggregator' && path.combined));
  const failed = path?.failed === id || (id === 'orchestrator' && path?.failed === 'orchestrator' && !path.reviewed);
  const dimmed = path?.started && !ran;
  return (
    <g opacity={dimmed ? 0.45 : 1}>
      <rect
        x={node.x - W / 2}
        y={node.y - H / 2}
        width={W}
        height={H}
        rx="8"
        fill={failed ? 'var(--color-danger-tint)' : ran ? 'white' : 'var(--color-paper)'}
        stroke={failed ? 'var(--color-danger)' : ran ? meta.color : 'var(--color-line-strong)'}
        strokeWidth={ran || failed ? 2.5 : 1.5}
      />
      <rect x={node.x - W / 2} y={node.y - H / 2} width="6" height={H} rx="3" fill={meta.color} />
      <text x={node.x + 3} y={node.y + 4.5} textAnchor="middle" fontSize="14.5" fontWeight="600" fill="var(--color-ink)" fontFamily="inherit">
        {node.label}
      </text>
    </g>
  );
}

export function WorkflowDiagram({ steps, caption }) {
  const path = steps ? pathFromSteps(steps) : null;
  const on = (flag) => Boolean(path?.started && flag);
  const n = NODES;
  const right = (k) => n[k].x + W / 2;
  const left = (k) => n[k].x - W / 2;

  return (
    <figure className="m-0">
      <svg viewBox="0 0 1100 310" className="h-auto w-full" role="img" aria-label="Product search workflow: Orchestrator, Query Understanding, Product Search, Result review, Query Relaxation loop, Result Aggregator">
        <defs>
          <marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 10 5 0 10z" fill="var(--color-line-strong)" />
          </marker>
          <marker id="arrow-active" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0 10 5 0 10z" fill="var(--color-teal)" />
          </marker>
        </defs>

        {/* start and end */}
        <circle cx="30" cy="160" r="9" fill="var(--color-ink)" />
        <text x="30" y="188" textAnchor="middle" fontSize="13.5" fill="var(--color-muted)">start</text>
        <circle cx={END_X} cy="160" r="9" fill="none" stroke="var(--color-ink)" strokeWidth="2" />
        <circle cx={END_X} cy="160" r="4.5" fill="var(--color-ink)" />

        {/* edges */}
        <line x1="40" y1="160" x2={left('orchestrator') - 2} y2="160" {...edgeStyle(on(true))} />
        {/* natural branch */}
        <path d={`M${n.orchestrator.x} ${n.orchestrator.y - H / 2} C ${n.orchestrator.x} 70, ${left('query_understanding') - 40} 62, ${left('query_understanding') - 2} 62`} fill="none" {...edgeStyle(on(path?.natural))} />
        <text x="226" y="92" fontSize="13.5" fill="var(--color-muted)">sentence</text>
        <path d={`M${right('query_understanding')} 62 C ${n.product_search.x} 62, ${n.product_search.x} 100, ${n.product_search.x} ${n.product_search.y - H / 2 - 2}`} fill="none" {...edgeStyle(on(path?.natural))} />
        {/* keyword branch */}
        <line x1={right('orchestrator')} y1="160" x2={left('product_search') - 2} y2="160" {...edgeStyle(on(path?.keyword))} />
        <text x="344" y="151" fontSize="13.5" fill="var(--color-muted)">keywords</text>
        {/* search -> review */}
        <line x1={right('product_search')} y1="160" x2={left('evaluate_results') - 2} y2="160" {...edgeStyle(on(path?.reviewed))} />
        {/* review -> relaxation -> search (loop) */}
        <path d={`M${n.evaluate_results.x} ${n.evaluate_results.y + H / 2} C ${n.evaluate_results.x} 240, ${right('query_relaxation') + 30} 268, ${right('query_relaxation') + 2} 268`} fill="none" {...edgeStyle(on(path?.relaxed))} />
        <path d={`M${left('query_relaxation')} 268 C ${n.product_search.x - 10} 268, ${n.product_search.x} 230, ${n.product_search.x} ${n.product_search.y + H / 2 + 2}`} fill="none" {...edgeStyle(on(path?.relaxed))} />
        <text x="796" y="252" fontSize="13.5" fill="var(--color-muted)">too few results{path?.relaxRounds ? ` (${path.relaxRounds}×)` : ''}</text>
        {/* review -> aggregator -> end */}
        <line x1={right('evaluate_results')} y1="160" x2={left('result_aggregator') - 2} y2="160" {...edgeStyle(on(path?.combined))} />
        <text x="878" y="150" textAnchor="middle" fontSize="13.5" fill="var(--color-muted)">enough</text>
        <line x1={right('result_aggregator')} y1="160" x2={END_X - 11} y2="160" {...edgeStyle(on(path?.combined))} />

        {Object.entries(NODES).map(([id, node]) => (
          <Node key={id} id={id} node={node} path={path} />
        ))}
      </svg>
      {caption && <figcaption className="mt-2 text-sm text-muted">{caption}</figcaption>}
    </figure>
  );
}
