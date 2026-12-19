/**
 * Execution log of one task: every step, in order, in its agent's colour.
 * Inputs and outputs can be expanded for inspection.
 */
import { agentMeta, EVENT_LABEL, formatMs } from '../lib/format';
import { JsonView } from './ui';

export function AgentTimeline({ steps, compact = false }) {
  if (!steps?.length) return <p className="text-sm text-muted">No steps recorded.</p>;
  return (
    <ol className="relative">
      {steps.map((step, i) => {
        const meta = agentMeta(step.agentKey);
        const failed = step.status === 'FAILED';
        const hasDetails = !compact && (step.input || step.output);
        return (
          <li key={step.id ?? i} className="relative grid grid-cols-[2.75rem_1fr] gap-3 pb-5 last:pb-0">
            {i < steps.length - 1 && (
              <span className="absolute left-[1.35rem] top-10 h-[calc(100%-2.25rem)] w-0.5 bg-line" aria-hidden="true" />
            )}
            <span
              className="relative z-10 flex h-10 w-11 items-center justify-center rounded-md border-2 bg-surface font-mono text-[0.68rem] font-semibold"
              style={{ borderColor: failed ? 'var(--color-danger)' : meta.color, color: failed ? 'var(--color-danger)' : meta.color }}
              title={meta.name}
            >
              {meta.short}
            </span>
            <div className={`min-w-0 rounded-md border px-3.5 py-2.5 ${failed ? 'border-danger/40 bg-danger-tint' : 'border-line bg-surface'}`}>
              <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
                <p className="text-sm">
                  <span className="font-semibold" style={{ color: failed ? 'var(--color-danger)' : meta.color }}>
                    {step.agentName || meta.name}
                  </span>
                  <span className="text-muted"> {(EVENT_LABEL[step.eventType] || step.eventType).toLowerCase()}</span>
                </p>
                <p className="font-mono text-xs text-muted">
                  {step.stepOrder ? `#${step.stepOrder} ` : ''}
                  {formatMs(step.durationMs)}
                </p>
              </div>
              <p className="mt-0.5 break-words text-sm text-ink-soft">{step.message}</p>
              {hasDetails && (
                <details className="mt-2">
                  <summary className="cursor-pointer text-xs font-semibold text-teal">Input and output</summary>
                  <div className="mt-2 grid gap-3 xl:grid-cols-2">
                    <div>
                      <p className="mb-1 text-xs font-semibold text-muted">Input</p>
                      <JsonView value={step.input} />
                    </div>
                    <div>
                      <p className="mb-1 text-xs font-semibold text-muted">Output</p>
                      <JsonView value={step.output} />
                    </div>
                  </div>
                </details>
              )}
            </div>
          </li>
        );
      })}
    </ol>
  );
}
