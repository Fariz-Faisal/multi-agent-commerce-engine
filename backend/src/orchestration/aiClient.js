/**
 * HTTP client for the Python AI service (FastAPI + LangGraph).
 *
 * Only the backend talks to the AI service; every request carries the
 * shared secret in the X-Internal-Key header.
 */
const env = require('../config/env');

class AiServiceUnavailableError extends Error {
  constructor(message, cause) {
    super(message);
    this.name = 'AiServiceUnavailableError';
    this.cause = cause;
  }
}

class AiServiceRequestError extends Error {
  constructor(status, detail) {
    super(typeof detail === 'string' ? detail : `AI service rejected the request (${status}).`);
    this.name = 'AiServiceRequestError';
    this.status = status;
    this.detail = detail;
  }
}

async function request(method, path, { body, timeoutMs = env.AI_SERVICE_TIMEOUT_MS } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response;
  try {
    response = await fetch(`${env.AI_SERVICE_URL}${path}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        'X-Internal-Key': env.AI_SERVICE_KEY,
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (error) {
    const reason = error.name === 'AbortError' ? `timed out after ${timeoutMs} ms` : 'is not reachable';
    throw new AiServiceUnavailableError(`AI service ${reason} (${env.AI_SERVICE_URL}).`, error);
  } finally {
    clearTimeout(timer);
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (response.status >= 500) {
    throw new AiServiceUnavailableError(`AI service error (HTTP ${response.status}).`);
  }
  if (!response.ok) {
    throw new AiServiceRequestError(response.status, payload?.detail ?? payload);
  }
  return payload;
}

/** Run a task through its LangGraph workflow. */
function runWorkflow(taskId, taskType, input) {
  return request('POST', '/workflows/run', { body: { task_id: taskId, task_type: taskType, input } });
}

/** Registered agents and workflows (with LangGraph Mermaid diagram). */
function getAgents() {
  return request('GET', '/agents', { timeoutMs: 5000 });
}

function getHealth() {
  return request('GET', '/health', { timeoutMs: 3000 });
}

module.exports = {
  runWorkflow,
  getAgents,
  getHealth,
  AiServiceUnavailableError,
  AiServiceRequestError,
};
