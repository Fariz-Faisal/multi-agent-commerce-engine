/**
 * Task lifecycle owner (AI Agent Coordination, backend side).
 *
 *   1. create task            status PENDING   step TASK_RECEIVED
 *   2. start                  status RUNNING
 *   3. call AI service        LangGraph runs the agents, returns output + trace
 *   4. store the agent steps  (ROUTED, AGENT_COMPLETED, RESULT_COMBINED, ...)
 *   5. finish                 status COMPLETED + step TASK_COMPLETED
 *                          or status FAILED    + step TASK_FAILED
 *
 * If the AI service is unreachable or a workflow fails, the task is honestly
 * recorded as FAILED. Task types that define a fallback (product search)
 * then answer with a basic database search marked as `degraded`.
 */
const { performance } = require('perf_hooks');
const db = require('../config/db');
const AppError = require('../utils/AppError');
const taskModel = require('../models/agentTaskModel');
const aiClient = require('./aiClient');
const { getTaskType } = require('./taskTypes');

function describeRequester(user) {
  return user ? `${user.role} ${user.email}` : 'a guest';
}

/** Convert the AI service trace (snake_case) to the step format of the model. */
function mapTrace(trace = []) {
  return trace.map((s) => ({
    agentKey: s.agent_key,
    eventType: s.event_type,
    status: s.status,
    message: s.message,
    input: s.input,
    output: s.output,
    startedAt: s.started_at,
    completedAt: s.completed_at,
    durationMs: s.duration_ms,
  }));
}

/** Validate a task input against its task type. Throws 422 on invalid input. */
function validateInput(taskType, rawInput) {
  const def = getTaskType(taskType);
  if (!def) throw AppError.badRequest(`Unknown task type '${taskType}'.`);
  const parsed = def.inputSchema.safeParse(rawInput ?? {});
  if (!parsed.success) {
    throw AppError.validation(
      parsed.error.issues.map((i) => ({ field: `input.${i.path.join('.')}`, message: i.message }))
    );
  }
  return parsed.data;
}

async function recordFailure(task, startedPerf, { message, errorDetails, steps = [], agentsInvolved = [], primaryAgent }) {
  return db.withTransaction(async (client) => {
    await taskModel.addSteps(
      task.id,
      [...steps, { agentKey: null, eventType: 'TASK_FAILED', status: 'FAILED', message, output: errorDetails }],
      client
    );
    return taskModel.finish(
      task.id,
      {
        status: 'FAILED',
        output: null,
        primaryAgent,
        agentsInvolved,
        errorMessage: message,
        errorDetails,
        durationMs: performance.now() - startedPerf,
      },
      client
    );
  });
}

/**
 * Run a task end to end.
 * @returns {{ task, output, degraded: boolean }}
 */
async function runTask({ user, taskType, input, allowFallback = true }) {
  const def = getTaskType(taskType);
  const taskInput = validateInput(taskType, input);
  const startedPerf = performance.now();

  // 1. PENDING + TASK_RECEIVED
  let task = await db.withTransaction(async (client) => {
    const created = await taskModel.create(
      { userId: user?.id, taskType, requestText: def.describe(taskInput), input: taskInput },
      client
    );
    await taskModel.addSteps(
      created.id,
      [{
        agentKey: null,
        eventType: 'TASK_RECEIVED',
        status: 'COMPLETED',
        message: `Task received by the Express API from ${describeRequester(user)}; sending to the agent orchestrator.`,
        input: taskInput,
        durationMs: 0,
      }],
      client
    );
    return created;
  });

  // 2. RUNNING
  task = await taskModel.markRunning(task.id);

  // 3. Call the AI service
  let result;
  try {
    result = await aiClient.runWorkflow(task.id, taskType, taskInput);
  } catch (error) {
    if (error instanceof aiClient.AiServiceRequestError) {
      const message = `AI service rejected the task (HTTP ${error.status}).`;
      task = await recordFailure(task, startedPerf, {
        message,
        errorDetails: { reason: 'AI_SERVICE_REJECTED', status: error.status, detail: error.detail },
      });
      if (error.status === 422) {
        const details = Array.isArray(error.detail)
          ? error.detail.map((d) => ({ field: `input.${d.field}`, message: d.message }))
          : [{ field: 'input', message: String(error.detail) }];
        throw AppError.validation(details);
      }
      throw new AppError(502, 'AI_SERVICE_ERROR', message);
    }

    // Unreachable / timeout / 5xx
    const useFallback = allowFallback && Boolean(def.fallback);
    task = await recordFailure(task, startedPerf, {
      message: `${error.message}${useFallback ? ' Basic database search used as fallback.' : ''}`,
      errorDetails: { reason: 'AI_SERVICE_UNAVAILABLE', fallbackUsed: useFallback },
    });
    if (!useFallback) {
      throw new AppError(503, 'AI_SERVICE_UNAVAILABLE', 'The AI service is not available right now.');
    }
    return { task, output: await def.fallback(taskInput), degraded: true };
  }

  const steps = mapTrace(result.trace);

  // 4a. Workflow failed inside an agent
  if (result.status !== 'COMPLETED') {
    const err = result.error || {};
    const useFallback = allowFallback && Boolean(def.fallback);
    task = await recordFailure(task, startedPerf, {
      message: `Agent '${err.agent || 'unknown'}' failed: ${err.message || 'unknown error'}${
        useFallback ? ' Basic database search used as fallback.' : ''
      }`,
      errorDetails: { reason: 'AGENT_FAILED', ...err, fallbackUsed: useFallback },
      steps,
      agentsInvolved: result.agents_involved,
      primaryAgent: result.primary_agent,
    });
    if (!useFallback) return { task, output: null, degraded: false };
    return { task, output: await def.fallback(taskInput), degraded: true };
  }

  // 4b + 5. Success: store agent steps and the unified output
  task = await db.withTransaction(async (client) => {
    await taskModel.addSteps(
      task.id,
      [
        ...steps,
        {
          agentKey: null,
          eventType: 'TASK_COMPLETED',
          status: 'COMPLETED',
          message: `Task completed in ${Math.round(performance.now() - startedPerf)} ms by ${result.agents_involved.length} agent(s): ${result.output.message}`,
          output: { total: result.output.total, agentsInvolved: result.agents_involved },
          durationMs: 0,
        },
      ],
      client
    );
    return taskModel.finish(
      task.id,
      {
        status: 'COMPLETED',
        output: result.output,
        primaryAgent: result.primary_agent,
        agentsInvolved: result.agents_involved,
        durationMs: performance.now() - startedPerf,
      },
      client
    );
  });

  return { task, output: result.output, degraded: false };
}

async function getTaskWithSteps(id) {
  const task = await taskModel.findById(id);
  if (!task) throw AppError.notFound(`Task #${id} not found.`);
  const steps = await taskModel.findSteps(id);
  return { ...task, steps };
}

module.exports = { runTask, getTaskWithSteps, validateInput, mapTrace };
