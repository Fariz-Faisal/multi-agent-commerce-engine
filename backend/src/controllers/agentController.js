/**
 * AI Agent Coordination monitoring endpoints (Module 2) - administrators only.
 */
const db = require('../config/db');
const taskModel = require('../models/agentTaskModel');
const taskService = require('../orchestration/taskService');
const aiClient = require('../orchestration/aiClient');
const { listTaskTypes } = require('../orchestration/taskTypes');

/** POST /api/agents/tasks  - submit a task directly (demonstration) */
async function createTask(req, res) {
  const { taskType, input } = req.validated.body;
  const result = await taskService.runTask({ user: req.user, taskType, input, allowFallback: false });
  const task = await taskService.getTaskWithSteps(result.task.id);
  res.status(201).json({ success: true, data: { task } });
}

/** GET /api/agents/tasks */
async function listTasks(req, res) {
  const { status, taskType, search, page, pageSize } = req.validated.query;
  const { total, tasks } = await taskModel.list({
    status,
    taskType,
    search,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });
  // The list omits full outputs (they can be large); the detail endpoint has them.
  const summaries = tasks.map(({ output, ...t }) => ({
    ...t,
    resultSummary: output ? { total: output.total, message: output.message } : null,
  }));
  res.json({
    success: true,
    data: { tasks: summaries, pagination: { page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) } },
  });
}

/** GET /api/agents/tasks/:id  - task with its full execution log */
async function getTask(req, res) {
  res.json({ success: true, data: { task: await taskService.getTaskWithSteps(req.validated.params.id) } });
}

/** GET /api/agents/tasks/:id/steps */
async function getTaskSteps(req, res) {
  const { id } = req.validated.params;
  const task = await taskService.getTaskWithSteps(id);
  res.json({ success: true, data: { taskId: id, status: task.status, steps: task.steps } });
}

/**
 * GET /api/agents/status
 * Combines: agent registry (database), live AI service health and agent
 * details (techniques, LangGraph diagram), and task statistics.
 */
async function status(req, res) {
  const [registryRows, stats] = await Promise.all([
    db.query('SELECT agent_key, name, description, module, version, is_enabled FROM agents ORDER BY id'),
    taskModel.stats(),
  ]);

  let aiService = { status: 'down', error: null };
  let live = { agents: [], workflows: [] };
  try {
    const [health, agents] = await Promise.all([aiClient.getHealth(), aiClient.getAgents()]);
    aiService = { status: health.status, database: health.database, tfidfVocabularySize: health.tfidf_vocabulary_size };
    live = agents;
  } catch (error) {
    aiService = { status: 'down', error: error.message };
  }

  const liveByKey = Object.fromEntries(live.agents.map((a) => [a.key, a]));
  const agents = registryRows.rows.map((r) => ({
    key: r.agent_key,
    name: r.name,
    description: r.description,
    module: r.module,
    version: r.version,
    enabled: r.is_enabled,
    technique: liveByKey[r.agent_key]?.technique ?? null,
    online: aiService.status !== 'down' && Boolean(liveByKey[r.agent_key]),
    stats: stats.byAgent[r.agent_key] || { executions: 0, failures: 0, avgDurationMs: null },
  }));

  res.json({
    success: true,
    data: {
      aiService,
      agents,
      workflows: live.workflows.map((w) => ({
        taskType: w.task_type,
        name: w.name,
        description: w.description,
        agents: w.agents,
        primaryAgent: w.primary_agent,
        mermaid: w.mermaid,
      })),
      taskTypes: listTaskTypes(),
      taskStats: { total: stats.total, byStatus: stats.byStatus, avgCompletedDurationMs: stats.avgCompletedDurationMs },
    },
  });
}

module.exports = { createTask, listTasks, getTask, getTaskSteps, status };
