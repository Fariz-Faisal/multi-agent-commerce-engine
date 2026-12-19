/**
 * The path a task took. Product search has a drawn workflow; the other
 * workflows show the agents in the order in which they ran.
 */
import { agentMeta } from '../lib/format';
import { WorkflowDiagram } from './WorkflowDiagram';

export function agentSequence(steps = []) {
  return steps
    .filter((s) => s.agentKey && ['AGENT_COMPLETED', 'AGENT_FAILED', 'ROUTED', 'RESULT_COMBINED'].includes(s.eventType))
    .map((s) => ({ agent: s.agentKey, failed: s.eventType === 'AGENT_FAILED' }))
    .filter((s, i, all) => i === 0 || s.agent !== all[i - 1].agent || s.failed !== all[i - 1].failed);
}

export function TaskPath({ taskType = 'product_search', steps }) {
  if (taskType === 'product_search') return <WorkflowDiagram steps={steps} />;
  const sequence = agentSequence(steps);
  if (!sequence.length) return <p className="text-sm text-muted">The task did not reach the agents.</p>;
  return (
    <ol className="flex flex-wrap items-center gap-y-3" aria-label="Agents in the order they ran">
      {sequence.map(({ agent, failed }, i) => {
        const meta = agentMeta(agent);
        const color = failed ? 'var(--color-danger)' : meta.color;
        return (
          <li key={i} className="flex items-center">
            {i > 0 && <span className="px-2 text-muted" aria-hidden="true">→</span>}
            <span className="rounded-md border-2 bg-surface px-3 py-2 text-sm font-semibold" style={{ borderColor: color, color }}>
              {meta.name}{failed && ' (failed)'}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
