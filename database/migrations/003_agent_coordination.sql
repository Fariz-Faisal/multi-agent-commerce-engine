-- =====================================================================
-- Migration 003: AI Agent Coordination (Module 2)
-- Agent registry, task tracking and step-by-step execution logging.
-- =====================================================================

-- ---------------------------------------------------------------------
-- agents: registry of specialized agents that are actually implemented.
-- Future agents (recommendation, fraud, forecasting, ...) are added as new
-- rows when their modules are built - no schema change is needed.
-- ---------------------------------------------------------------------
CREATE TABLE agents (
  id           SERIAL PRIMARY KEY,
  agent_key    VARCHAR(60) NOT NULL UNIQUE,
  name         VARCHAR(100) NOT NULL,
  description  TEXT NOT NULL,
  module       VARCHAR(100) NOT NULL,
  version      VARCHAR(20) NOT NULL DEFAULT '1.0.0',
  is_enabled   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agents_key_format CHECK (agent_key ~ '^[a-z][a-z0-9_]*$')
);

CREATE TRIGGER trg_agents_updated_at
  BEFORE UPDATE ON agents
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- agent_tasks: one row per request handled by the orchestrator.
--   id is BIGSERIAL so tasks have short, readable IDs (#1024) for demos.
--   status lifecycle: PENDING -> RUNNING -> COMPLETED | FAILED
-- ---------------------------------------------------------------------
CREATE TABLE agent_tasks (
  id               BIGSERIAL PRIMARY KEY,
  user_id          UUID REFERENCES users(id) ON DELETE SET NULL,
  task_type        VARCHAR(60) NOT NULL,
  request_text     TEXT,
  input            JSONB NOT NULL DEFAULT '{}'::jsonb,
  output           JSONB,
  status           VARCHAR(20) NOT NULL DEFAULT 'PENDING',
  primary_agent    VARCHAR(60) REFERENCES agents(agent_key) ON UPDATE CASCADE,
  agents_involved  TEXT[] NOT NULL DEFAULT '{}',
  error_message    TEXT,
  error_details    JSONB,
  started_at       TIMESTAMPTZ,
  completed_at     TIMESTAMPTZ,
  duration_ms      INTEGER,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT agent_tasks_status_check
    CHECK (status IN ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED')),
  CONSTRAINT agent_tasks_task_type_format
    CHECK (task_type ~ '^[a-z][a-z0-9_]*$'),
  CONSTRAINT agent_tasks_duration_nonneg
    CHECK (duration_ms IS NULL OR duration_ms >= 0),
  CONSTRAINT agent_tasks_finished_has_time
    CHECK (status NOT IN ('COMPLETED', 'FAILED') OR completed_at IS NOT NULL)
);

CREATE INDEX idx_agent_tasks_status_created ON agent_tasks(status, created_at DESC);
CREATE INDEX idx_agent_tasks_user_created   ON agent_tasks(user_id, created_at DESC);
CREATE INDEX idx_agent_tasks_type           ON agent_tasks(task_type);

-- ---------------------------------------------------------------------
-- agent_task_steps: the execution log of a task.
--   Example sequence for one search task:
--     TASK_RECEIVED -> ROUTED -> AGENT_STARTED/AGENT_COMPLETED (per agent)
--     -> RESULT_COMBINED -> TASK_COMPLETED
-- ---------------------------------------------------------------------
CREATE TABLE agent_task_steps (
  id            BIGSERIAL PRIMARY KEY,
  task_id       BIGINT NOT NULL REFERENCES agent_tasks(id) ON DELETE CASCADE,
  step_order    INTEGER NOT NULL,
  agent_key     VARCHAR(60) REFERENCES agents(agent_key) ON UPDATE CASCADE,
  event_type    VARCHAR(30) NOT NULL,
  status        VARCHAR(20) NOT NULL,
  message       TEXT,
  input         JSONB,
  output        JSONB,
  started_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at  TIMESTAMPTZ,
  duration_ms   INTEGER,
  CONSTRAINT agent_task_steps_event_check CHECK (event_type IN (
    'TASK_RECEIVED', 'ROUTED', 'AGENT_STARTED', 'AGENT_COMPLETED',
    'AGENT_FAILED', 'RESULT_COMBINED', 'TASK_COMPLETED', 'TASK_FAILED'
  )),
  CONSTRAINT agent_task_steps_status_check
    CHECK (status IN ('PENDING', 'RUNNING', 'COMPLETED', 'FAILED')),
  CONSTRAINT agent_task_steps_order_unique UNIQUE (task_id, step_order)
);

CREATE INDEX idx_agent_task_steps_task ON agent_task_steps(task_id, step_order);
