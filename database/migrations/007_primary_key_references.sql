-- =====================================================================
-- Migration 007: foreign keys refer to primary keys
-- Three columns referred to natural keys (agents.agent_key and
-- categories.slug). Each is replaced by an integer column that refers to
-- the primary key id of the same table; existing data is carried over.
--   agent_tasks.primary_agent      -> agent_tasks.primary_agent_id
--   agent_task_steps.agent_key     -> agent_task_steps.agent_id
--   search_synonyms.category_slug  -> search_synonyms.category_id
-- =====================================================================

ALTER TABLE agent_tasks
  ADD COLUMN primary_agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL;
UPDATE agent_tasks t SET primary_agent_id = a.id
  FROM agents a WHERE a.agent_key = t.primary_agent;
ALTER TABLE agent_tasks DROP COLUMN primary_agent;

ALTER TABLE agent_task_steps
  ADD COLUMN agent_id INTEGER REFERENCES agents(id) ON DELETE SET NULL;
UPDATE agent_task_steps s SET agent_id = a.id
  FROM agents a WHERE a.agent_key = s.agent_key;
ALTER TABLE agent_task_steps DROP COLUMN agent_key;
CREATE INDEX idx_agent_task_steps_agent ON agent_task_steps(agent_id);

ALTER TABLE search_synonyms
  ADD COLUMN category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL;
UPDATE search_synonyms s SET category_id = c.id
  FROM categories c WHERE c.slug = s.category_slug;
ALTER TABLE search_synonyms DROP COLUMN category_slug;
