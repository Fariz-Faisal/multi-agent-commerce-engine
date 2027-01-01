import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { agentApi } from '../../api/endpoints';
import { AgentTimeline } from '../../components/AgentTimeline';
import { TaskPath } from '../../components/TaskPath';
import { Alert, JsonView, Spinner, StatusPill } from '../../components/ui';
import { AGENTS, formatDateTime, formatMs, formatPKR, TASK_TYPE_LABEL } from '../../lib/format';

function OutputSummary({ output }) {
  if (!output) return null;
  const products = output.results || output.products || [];
  return (
    <section aria-labelledby="output-heading" className="rounded-lg border border-line bg-surface p-5">
      <h2 id="output-heading" className="text-lg font-semibold">Unified result</h2>
      <p className="mt-1 text-ink-soft">{output.message}</p>
      {output.reply && (
        <>
          <h3 className="mt-5 text-sm font-semibold">Reply to the customer</h3>
          <p className="mt-2 whitespace-pre-line rounded-md border border-line bg-paper p-3 text-sm">{output.reply}</p>
        </>
      )}
      {output.understood?.interpretations?.length > 0 && (
        <>
          <h3 className="mt-5 text-sm font-semibold">Requirements extracted</h3>
          <ul className="mt-2 flex flex-wrap gap-1.5">
            {output.understood.interpretations.map((i) => (
              <li key={i} className="rounded bg-marker-tint px-2 py-0.5 text-sm text-marker-ink">{i}</li>
            ))}
          </ul>
        </>
      )}
      {output.relaxations?.length > 0 && (
        <>
          <h3 className="mt-5 text-sm font-semibold">Relaxations applied</h3>
          <ul className="mt-2 list-disc pl-5 text-sm text-ink-soft">
            {output.relaxations.map((r) => <li key={r.action}>{r.description}</li>)}
          </ul>
        </>
      )}
      {products.length > 0 && (
        <>
          <h3 className="mt-5 text-sm font-semibold">{output.reply ? 'Products shown' : 'Top results'}</h3>
          <ol className="mt-2 divide-y divide-line rounded-md border border-line">
            {products.slice(0, 5).map((p, i) => (
              <li key={p.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                <span className="w-5 font-mono text-muted">{i + 1}</span>
                <span className="flex-1 font-medium">{p.name}</span>
                <span className="text-ink-soft">{formatPKR(p.price)}</span>
                {p.relevance?.score != null && <span className="w-14 text-right font-mono text-xs text-muted">{p.relevance.score}</span>}
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}

export default function TaskDetail() {
  const { id } = useParams();
  const [task, setTask] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    setTask(null);
    agentApi.task(id).then((r) => setTask(r.data.task)).catch((e) => setError(e.message));
  }, [id]);

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <Link to="/admin/agents" className="text-sm font-semibold text-teal hover:underline">Back to Agent Monitor</Link>

      {error && <Alert tone="error" className="mt-6">{error}</Alert>}
      {!task && !error && <div className="flex justify-center py-20 text-muted"><Spinner /></div>}

      {task && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <h1 className="display font-mono text-3xl">Task #{task.id}</h1>
            <StatusPill status={task.status} />
          </div>
          <p className="mt-2 text-xl font-medium">{task.requestText}</p>
          <dl className="mt-4 grid gap-x-8 gap-y-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
            <div><dt className="text-muted">Task type</dt><dd className="font-medium">{TASK_TYPE_LABEL[task.taskType] || 'Task'} ({task.taskType})</dd></div>
            <div><dt className="text-muted">Submitted by</dt><dd className="font-medium">{task.userEmail || 'Guest'}</dd></div>
            <div><dt className="text-muted">Received</dt><dd className="font-medium">{formatDateTime(task.createdAt)}</dd></div>
            <div><dt className="text-muted">Execution time</dt><dd className="font-mono font-medium">{formatMs(task.durationMs)}</dd></div>
            <div className="sm:col-span-2 lg:col-span-4">
              <dt className="text-muted">Agents involved</dt>
              <dd className="mt-1 flex flex-wrap gap-1.5">
                {(task.agentsInvolved || []).length === 0 && <span className="text-muted">None (the task did not reach the agents)</span>}
                {(task.agentsInvolved || []).map((a) => (
                  <span key={a} className="rounded border-2 px-2 py-0.5 text-xs font-semibold" style={{ borderColor: AGENTS[a]?.color, color: AGENTS[a]?.color }}>
                    {AGENTS[a]?.name || a}
                  </span>
                ))}
              </dd>
            </div>
          </dl>

          {task.status === 'FAILED' && (
            <Alert tone="error" title="Why this task failed" className="mt-6">
              {task.errorMessage}
              {task.errorDetails?.fallbackUsed && ' The customer still received a basic result from the database.'}
            </Alert>
          )}

          <section aria-labelledby="path-heading" className="mt-8 rounded-lg border border-line bg-surface p-5">
            <h2 id="path-heading" className="text-lg font-semibold">Path through the workflow</h2>
            <div className="mt-3"><TaskPath taskType={task.taskType} steps={task.steps} /></div>
          </section>

          <div className="mt-8 grid gap-8 lg:grid-cols-[minmax(0,1fr)_24rem]">
            <section aria-labelledby="log-heading">
              <h2 id="log-heading" className="mb-4 text-xl font-semibold">Execution log ({task.steps.length} steps)</h2>
              <AgentTimeline steps={task.steps} />
            </section>
            <div className="space-y-6">
              <OutputSummary output={task.output} />
              <section className="rounded-lg border border-line bg-surface p-5">
                <h2 className="text-lg font-semibold">Task input</h2>
                <div className="mt-3"><JsonView value={task.input} /></div>
              </section>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
