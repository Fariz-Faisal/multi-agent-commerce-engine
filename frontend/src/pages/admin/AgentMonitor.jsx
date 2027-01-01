/**
 * Agent Monitor (Module 2: AI Agent Coordination) - administrators only.
 * Built for demonstrating the coordination layer: submit a task, watch the
 * route it took, and inspect every logged step.
 */
import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router';
import { agentApi } from '../../api/endpoints';
import { AgentTimeline } from '../../components/AgentTimeline';
import { TaskPath } from '../../components/TaskPath';
import { Alert, Button, EmptyState, PageHeader, Pagination, Select, Spinner, StatusPill, TextInput } from '../../components/ui';
import { AGENTS, formatMs, TASK_TYPE_LABEL, timeAgo } from '../../lib/format';

const WORKFLOWS = {
  product_search: {
    examples: ['Show me gaming laptops under 200,000 with 16GB RAM', 'wireless headphones', 'apple laptop under 100000', 'samsng galxy'],
    input: (text, mode) => ({ query: text, mode, limit: 10 }),
  },
  shopping_assistant: {
    examples: ['Compare iPhone 16 and Galaxy S25', 'What is AMOLED?', 'Phone with a good camera', 'Show me a phone like the Pixel 9'],
    input: (text) => ({ message: text }),
  },
  recommendations: { examples: [], input: () => ({}) },
};

function ServiceStatus({ status, onRefresh, refreshing }) {
  const ai = status?.aiService;
  const stats = status?.taskStats;
  const online = ai && ai.status !== 'down';
  return (
    <div className="flex flex-wrap items-center gap-x-8 gap-y-3 rounded-lg border border-line bg-surface px-5 py-4">
      <div className="flex items-center gap-2.5">
        <span className={`h-2.5 w-2.5 rounded-full ${online ? 'bg-teal' : 'bg-danger'}`} aria-hidden="true" />
        <span className="font-semibold">{online ? 'AI service online' : 'AI service offline'}</span>
        {!online && ai?.error && <span className="text-sm text-muted">{ai.error}</span>}
      </div>
      {stats && (
        <dl className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          <div className="flex gap-1.5"><dt className="text-muted">Tasks</dt><dd className="font-semibold">{stats.total}</dd></div>
          <div className="flex gap-1.5"><dt className="text-muted">Completed</dt><dd className="font-semibold text-teal">{stats.byStatus.COMPLETED}</dd></div>
          <div className="flex gap-1.5"><dt className="text-muted">Failed</dt><dd className="font-semibold text-danger">{stats.byStatus.FAILED}</dd></div>
          <div className="flex gap-1.5"><dt className="text-muted">Running</dt><dd className="font-semibold">{stats.byStatus.RUNNING + stats.byStatus.PENDING}</dd></div>
          <div className="flex gap-1.5"><dt className="text-muted">Average time</dt><dd className="font-semibold">{formatMs(stats.avgCompletedDurationMs)}</dd></div>
        </dl>
      )}
      <Button variant="ghost" size="sm" className="ml-auto" onClick={onRefresh} loading={refreshing}>Refresh</Button>
    </div>
  );
}

function RunTask({ onDone }) {
  const [type, setType] = useState('product_search');
  const [query, setQuery] = useState(WORKFLOWS.product_search.examples[0]);
  const { examples, input } = WORKFLOWS[type];
  const [mode, setMode] = useState('auto');
  const [running, setRunning] = useState(false);
  const [task, setTask] = useState(null);
  const [error, setError] = useState(null);

  async function run(e) {
    e?.preventDefault();
    setRunning(true);
    setError(null);
    try {
      const res = await agentApi.submit(type, input(query, mode));
      setTask(res.data.task);
      onDone(res.data.task);
    } catch (err) {
      setError(err);
      setTask(null);
      onDone(null);
    } finally {
      setRunning(false);
    }
  }

  return (
    <section aria-labelledby="run-heading" className="rounded-lg border border-line bg-surface p-5">
      <h2 id="run-heading" className="text-lg font-semibold">Run a task</h2>
      <p className="mt-1 text-sm text-muted">Sends a task to the agents and records every step.</p>
      <form onSubmit={run} className="mt-4 space-y-3">
        <label htmlFor="task-type" className="sr-only">Workflow</label>
        <Select id="task-type" value={type} onChange={(e) => { setType(e.target.value); setQuery(WORKFLOWS[e.target.value].examples[0] || ''); }}>
          {Object.keys(WORKFLOWS).map((key) => <option key={key} value={key}>{TASK_TYPE_LABEL[key]}</option>)}
        </Select>
        {examples.length > 0 ? (
          <>
            <label htmlFor="task-query" className="sr-only">Request</label>
            <TextInput id="task-query" value={query} onChange={(e) => setQuery(e.target.value)} maxLength={300} />
          </>
        ) : <p className="text-sm text-muted">Runs the recommendations for a visitor without history.</p>}
        <div className="flex flex-wrap gap-2">
          {examples.map((q) => (
            <button key={q} type="button" onClick={() => setQuery(q)} className={`rounded-full border px-2.5 py-0.5 text-xs ${query === q ? 'border-ink text-ink' : 'border-line-strong text-ink-soft hover:border-ink'}`}>
              {q}
            </button>
          ))}
        </div>
        <div className="flex gap-3">
          {type === 'product_search' && (
            <>
              <label htmlFor="task-mode" className="sr-only">Mode</label>
              <Select id="task-mode" value={mode} onChange={(e) => setMode(e.target.value)} className="min-w-0 flex-1">
                <option value="auto">Orchestrator decides</option>
                <option value="natural">Force natural language</option>
                <option value="keyword">Force keyword</option>
              </Select>
            </>
          )}
          <Button type="submit" loading={running} disabled={examples.length > 0 && !query.trim()} className="shrink-0 whitespace-nowrap">Run task</Button>
        </div>
      </form>

      {error && (
        <Alert tone="error" className="mt-4" title={error.status === 503 ? 'AI service unavailable' : 'Task was not accepted'}>
          {error.message} {error.status === 503 && 'The failed task was still recorded in the list below.'}
        </Alert>
      )}

      {task && (
        <div className="mt-5 border-t border-line pt-4">
          <div className="flex flex-wrap items-center gap-3">
            <Link to={`/admin/agents/tasks/${task.id}`} className="font-mono text-sm font-semibold text-teal hover:underline">Task #{task.id}</Link>
            <StatusPill status={task.status} />
            <span className="text-sm text-muted">{formatMs(task.durationMs)}</span>
            {task.output && <span className="text-sm text-muted">{task.output.message}</span>}
          </div>
          <p className="mt-2 text-sm text-muted">
            {task.steps.length} steps logged. The path and the log are shown alongside.
          </p>
        </div>
      )}
    </section>
  );
}

function AgentsTable({ agents }) {
  return (
    <div className="overflow-x-auto rounded-lg border border-line bg-surface">
      <table className="w-full min-w-[46rem] text-left text-sm">
        <caption className="sr-only">Registered agents</caption>
        <thead className="border-b border-line text-muted">
          <tr>
            <th scope="col" className="px-4 py-3 font-semibold">Agent</th>
            <th scope="col" className="px-4 py-3 font-semibold">Technique</th>
            <th scope="col" className="px-4 py-3 font-semibold">Status</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Steps logged</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Failures</th>
            <th scope="col" className="px-4 py-3 text-right font-semibold">Avg time</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {agents.map((a) => (
            <tr key={a.key} className="align-top">
              <td className="px-4 py-3">
                <div className="flex items-center gap-2">
                  <span className="h-2.5 w-2.5 shrink-0 rounded-sm" style={{ background: AGENTS[a.key]?.color }} aria-hidden="true" />
                  <span className="font-semibold">{a.name}</span>
                </div>
                <p className="mt-0.5 text-xs text-muted">{a.module}, v{a.version}</p>
              </td>
              <td className="max-w-xs px-4 py-3 text-ink-soft">{a.technique || <span className="text-muted">Unknown while offline</span>}</td>
              <td className="px-4 py-3">
                <StatusPill status={a.online ? 'active' : 'suspended'}>{a.online ? 'Online' : 'Offline'}</StatusPill>
              </td>
              <td className="px-4 py-3 text-right font-mono">{a.stats.executions}</td>
              <td className={`px-4 py-3 text-right font-mono ${a.stats.failures ? 'text-danger' : ''}`}>{a.stats.failures}</td>
              <td className="px-4 py-3 text-right font-mono">{formatMs(a.stats.avgDurationMs)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function TasksTable({ refreshKey }) {
  const [filters, setFilters] = useState({ status: '', taskType: '', search: '', page: 1 });
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    agentApi
      .tasks({ status: filters.status, taskType: filters.taskType, search: filters.search, page: filters.page, pageSize: 15 })
      .then((r) => !cancelled && setData(r.data))
      .catch((e) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [filters, refreshKey]);

  return (
    <section aria-labelledby="tasks-heading">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="tasks-heading" className="text-xl font-semibold">Task log</h2>
        <form className="flex flex-wrap gap-2" onSubmit={(e) => e.preventDefault()}>
          <label htmlFor="task-search" className="sr-only">Search tasks</label>
          <TextInput
            id="task-search"
            placeholder="Search request or task ID"
            className="h-9 w-60"
            value={filters.search}
            onChange={(e) => setFilters({ ...filters, search: e.target.value, page: 1 })}
          />
          <label htmlFor="task-type-filter" className="sr-only">Workflow</label>
          <Select id="task-type-filter" className="h-9 w-auto" value={filters.taskType} onChange={(e) => setFilters({ ...filters, taskType: e.target.value, page: 1 })}>
            <option value="">All workflows</option>
            {Object.entries(TASK_TYPE_LABEL).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </Select>
          <label htmlFor="task-status" className="sr-only">Status</label>
          <Select id="task-status" className="h-9 w-auto" value={filters.status} onChange={(e) => setFilters({ ...filters, status: e.target.value, page: 1 })}>
            <option value="">All statuses</option>
            <option value="COMPLETED">Completed</option>
            <option value="FAILED">Failed</option>
            <option value="RUNNING">Running</option>
            <option value="PENDING">Pending</option>
          </Select>
        </form>
      </div>

      {error && <Alert tone="error" className="mt-4">{error}</Alert>}
      {!data && !error && <div className="flex justify-center py-10 text-muted"><Spinner /></div>}
      {data && data.tasks.length === 0 && (
        <div className="mt-4"><EmptyState title="No tasks match">Run a task above, or search products as a customer.</EmptyState></div>
      )}
      {data && data.tasks.length > 0 && (
        <>
          <div className="mt-4 overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full min-w-[52rem] text-left text-sm">
              <caption className="sr-only">Agent tasks, newest first</caption>
              <thead className="border-b border-line text-muted">
                <tr>
                  <th scope="col" className="px-4 py-3 font-semibold">Task</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Request</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Agents</th>
                  <th scope="col" className="px-4 py-3 text-right font-semibold">Time</th>
                  <th scope="col" className="px-4 py-3 font-semibold">Submitted by</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {data.tasks.map((t) => (
                  <tr key={t.id} className="hover:bg-paper">
                    <td className="px-4 py-3">
                      <Link to={`/admin/agents/tasks/${t.id}`} className="font-mono font-semibold text-teal hover:underline">#{t.id}</Link>
                      <p className="text-xs text-muted">{timeAgo(t.createdAt)}</p>
                      <p className="text-xs text-muted">{TASK_TYPE_LABEL[t.taskType]}</p>
                    </td>
                    <td className="max-w-xs px-4 py-3">
                      <p className="truncate font-medium" title={t.requestText}>{t.requestText}</p>
                      <p className="truncate text-xs text-muted">{t.resultSummary?.message || t.errorMessage}</p>
                    </td>
                    <td className="px-4 py-3"><StatusPill status={t.status} /></td>
                    <td className="px-4 py-3">
                      <div className="flex gap-1">
                        {(t.agentsInvolved || []).map((a) => (
                          <span key={a} title={AGENTS[a]?.name || a} className="rounded px-1.5 py-0.5 font-mono text-[0.65rem] font-semibold text-white" style={{ background: AGENTS[a]?.color || 'var(--color-agent-system)' }}>
                            {AGENTS[a]?.short || a}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-right font-mono">{formatMs(t.durationMs)}</td>
                    <td className="px-4 py-3 text-ink-soft">{t.userEmail || 'Guest'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="mt-4">
            <Pagination page={data.pagination.page} totalPages={data.pagination.totalPages} onChange={(page) => setFilters({ ...filters, page })} />
          </div>
        </>
      )}
    </section>
  );
}

export default function AgentMonitor() {
  const [status, setStatus] = useState(null);
  const [error, setError] = useState('');
  const [refreshing, setRefreshing] = useState(false);
  const [lastTask, setLastTask] = useState(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const load = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await agentApi.status();
      setStatus(res.data);
      setError('');
    } catch (e) {
      setError(e.message);
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  function handleTaskDone(task) {
    setLastTask(task);
    setRefreshKey((k) => k + 1);
    load();
  }

  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <PageHeader
        title="Agent Monitor"
        description="Every search, recommendation, chat message, fraud check and forecast is a task coordinated by LangGraph: the Orchestrator routes it between specialised agents, and every step is stored."
      />
      {error && <Alert tone="error" className="mb-6">{error}</Alert>}
      <ServiceStatus status={status} onRefresh={() => { load(); setRefreshKey((k) => k + 1); }} refreshing={refreshing} />

      <div className="mt-8 grid gap-6 xl:grid-cols-[24rem_minmax(0,1fr)]">
        <div className="xl:sticky xl:top-24 xl:self-start">
          <RunTask onDone={handleTaskDone} />
        </div>
        <section aria-labelledby="graph-heading" className="rounded-lg border border-line bg-surface p-5">
          <h2 id="graph-heading" className="text-lg font-semibold">{TASK_TYPE_LABEL[lastTask?.taskType || 'product_search']} workflow</h2>
          <p className="mt-1 text-sm text-muted">
            {lastTask
              ? `Highlighted: the path task #${lastTask.id} took through the LangGraph workflow.`
              : 'Run a task to highlight the path it takes through the LangGraph workflow.'}
          </p>
          <div className="mt-4">
            <TaskPath taskType={lastTask?.taskType} steps={lastTask?.steps} />
          </div>
          {lastTask && (
            <div className="mt-6 border-t border-line pt-5">
              <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold">Execution log of task #{lastTask.id}</h3>
                <Link to={`/admin/agents/tasks/${lastTask.id}`} className="text-sm font-semibold text-teal hover:underline">Open full details</Link>
              </div>
              <AgentTimeline steps={lastTask.steps} compact />
            </div>
          )}
        </section>
      </div>

      <section aria-labelledby="agents-heading" className="mt-10">
        <h2 id="agents-heading" className="mb-4 text-xl font-semibold">Registered agents</h2>
        {status ? <AgentsTable agents={status.agents} /> : <div className="flex justify-center py-8 text-muted"><Spinner /></div>}
      </section>

      <div className="mt-10">
        <TasksTable refreshKey={refreshKey} />
      </div>
    </div>
  );
}
