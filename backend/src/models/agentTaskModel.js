/**
 * Data access for agent tasks and their execution steps
 * (AI Agent Coordination - task tracking and execution logging).
 */
const db = require('../config/db');

function toTask(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name ?? undefined,
    userEmail: row.user_email ?? undefined,
    taskType: row.task_type,
    requestText: row.request_text,
    input: row.input,
    output: row.output,
    status: row.status,
    primaryAgent: row.primary_agent,
    agentsInvolved: row.agents_involved,
    errorMessage: row.error_message,
    errorDetails: row.error_details,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
  };
}

function toStep(row) {
  return {
    id: row.id,
    stepOrder: row.step_order,
    agentKey: row.agent_key,
    agentName: row.agent_name ?? null,
    eventType: row.event_type,
    status: row.status,
    message: row.message,
    input: row.input,
    output: row.output,
    startedAt: row.started_at,
    completedAt: row.completed_at,
    durationMs: row.duration_ms === null ? null : Number(row.duration_ms),
  };
}

async function create({ userId, taskType, requestText, input }, client = db) {
  const { rows } = await client.query(
    `INSERT INTO agent_tasks (user_id, task_type, request_text, input, status)
     VALUES ($1, $2, $3, $4, 'PENDING') RETURNING *`,
    [userId || null, taskType, requestText || null, JSON.stringify(input)]
  );
  return toTask(rows[0]);
}

async function markRunning(id, client = db) {
  const { rows } = await client.query(
    `UPDATE agent_tasks SET status = 'RUNNING', started_at = NOW() WHERE id = $1 RETURNING *`,
    [id]
  );
  return toTask(rows[0]);
}

async function finish(id, { status, output, primaryAgent, agentsInvolved, errorMessage, errorDetails, durationMs }, client = db) {
  const { rows } = await client.query(
    `WITH updated AS (
       UPDATE agent_tasks
          SET status = $2, output = $3,
              primary_agent_id = (SELECT id FROM agents WHERE agent_key = $4),
              agents_involved = $5, error_message = $6, error_details = $7,
              completed_at = NOW(), duration_ms = $8
        WHERE id = $1 RETURNING *)
     SELECT updated.*, a.agent_key AS primary_agent
       FROM updated LEFT JOIN agents a ON a.id = updated.primary_agent_id`,
    [
      id,
      status,
      output === undefined || output === null ? null : JSON.stringify(output),
      primaryAgent || null,
      agentsInvolved || [],
      errorMessage || null,
      errorDetails ? JSON.stringify(errorDetails) : null,
      Math.max(0, Math.round(durationMs)),
    ]
  );
  return toTask(rows[0]);
}

async function nextStepOrder(taskId, client = db) {
  const { rows } = await client.query(
    'SELECT COALESCE(MAX(step_order), 0) + 1 AS next FROM agent_task_steps WHERE task_id = $1',
    [taskId]
  );
  return rows[0].next;
}

/**
 * Insert steps in order. Each step:
 * { agentKey, eventType, status, message, input, output, startedAt, completedAt, durationMs }
 * Unknown agent keys (not in the agents table) are stored as NULL with the
 * key kept in the message, so a new Python agent never breaks logging.
 */
async function addSteps(taskId, steps, client = db) {
  if (!steps.length) return;
  const { rows: known } = await client.query('SELECT id, agent_key FROM agents');
  const idByKey = new Map(known.map((r) => [r.agent_key, r.id]));
  let order = await nextStepOrder(taskId, client);

  for (const step of steps) {
    const agentId = step.agentKey ? idByKey.get(step.agentKey) ?? null : null;
    const message =
      step.agentKey && !agentId ? `[${step.agentKey}] ${step.message || ''}`.trim() : step.message || null;
    await client.query(
      `INSERT INTO agent_task_steps
         (task_id, step_order, agent_id, event_type, status, message, input, output,
          started_at, completed_at, duration_ms)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9, NOW()), COALESCE($10, NOW()), $11)`,
      [
        taskId,
        order,
        agentId,
        step.eventType,
        step.status,
        message,
        step.input ? JSON.stringify(step.input) : null,
        step.output ? JSON.stringify(step.output) : null,
        step.startedAt || null,
        step.completedAt || null,
        step.durationMs === undefined || step.durationMs === null ? null : Math.round(step.durationMs),
      ]
    );
    order += 1;
  }
}

const TASK_SELECT = `
  SELECT t.*, pa.agent_key AS primary_agent, u.full_name AS user_name, u.email AS user_email
    FROM agent_tasks t
    LEFT JOIN agents pa ON pa.id = t.primary_agent_id
    LEFT JOIN users u ON u.id = t.user_id`;

async function findById(id, client = db) {
  const { rows } = await client.query(`${TASK_SELECT} WHERE t.id = $1`, [id]);
  return toTask(rows[0]);
}

async function findSteps(taskId, client = db) {
  const { rows } = await client.query(
    `SELECT s.*, a.agent_key, a.name AS agent_name
       FROM agent_task_steps s LEFT JOIN agents a ON a.id = s.agent_id
      WHERE s.task_id = $1 ORDER BY s.step_order`,
    [taskId]
  );
  return rows.map(toStep);
}

async function list({ status, taskType, userId, search, limit, offset }, client = db) {
  const conditions = [];
  const params = [];
  if (status) {
    params.push(status);
    conditions.push(`t.status = $${params.length}`);
  }
  if (taskType) {
    params.push(taskType);
    conditions.push(`t.task_type = $${params.length}`);
  }
  if (userId) {
    params.push(userId);
    conditions.push(`t.user_id = $${params.length}`);
  }
  if (search) {
    params.push(`%${search}%`);
    conditions.push(`(t.request_text ILIKE $${params.length} OR t.id::text = $${params.length}::text)`);
  }
  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  const { rows: countRows } = await client.query(`SELECT COUNT(*)::int AS total FROM agent_tasks t ${where}`, params);
  params.push(limit, offset);
  const { rows } = await client.query(
    `${TASK_SELECT} ${where} ORDER BY t.id DESC LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  );
  return { total: countRows[0].total, tasks: rows.map(toTask) };
}

async function stats(client = db) {
  const { rows } = await client.query(`
    SELECT status, COUNT(*)::int AS count, ROUND(AVG(duration_ms))::int AS avg_duration_ms
      FROM agent_tasks GROUP BY status`);
  const byStatus = { PENDING: 0, RUNNING: 0, COMPLETED: 0, FAILED: 0 };
  let total = 0;
  let avgCompletedMs = null;
  for (const r of rows) {
    byStatus[r.status] = r.count;
    total += r.count;
    if (r.status === 'COMPLETED') avgCompletedMs = r.avg_duration_ms;
  }
  const { rows: agentRows } = await client.query(`
    SELECT a.agent_key, COUNT(*)::int AS executions,
           COUNT(*) FILTER (WHERE s.status = 'FAILED')::int AS failures,
           ROUND(AVG(s.duration_ms))::int AS avg_duration_ms
      FROM agent_task_steps s JOIN agents a ON a.id = s.agent_id
     WHERE s.event_type IN ('AGENT_COMPLETED', 'AGENT_FAILED', 'ROUTED', 'RESULT_COMBINED')
     GROUP BY a.agent_key`);
  return {
    total,
    byStatus,
    avgCompletedDurationMs: avgCompletedMs,
    byAgent: Object.fromEntries(
      agentRows.map((r) => [r.agent_key, { executions: r.executions, failures: r.failures, avgDurationMs: r.avg_duration_ms }])
    ),
  };
}

/** Mark tasks left RUNNING/PENDING by a crash or restart as FAILED. */
async function failStale(minutes = 10, client = db) {
  const { rowCount } = await client.query(
    `UPDATE agent_tasks
        SET status = 'FAILED', completed_at = NOW(),
            error_message = 'Task did not finish (server restarted or timed out).',
            duration_ms = GREATEST(0, (EXTRACT(EPOCH FROM (NOW() - COALESCE(started_at, created_at))) * 1000)::int)
      WHERE status IN ('PENDING', 'RUNNING') AND created_at < NOW() - ($1 || ' minutes')::interval`,
    [String(minutes)]
  );
  return rowCount;
}

module.exports = { create, markRunning, finish, addSteps, findById, findSteps, list, stats, failStale };
