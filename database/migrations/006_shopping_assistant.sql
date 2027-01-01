-- =====================================================================
-- Migration 006: AI Shopping Assistant (Module 6)
-- =====================================================================

-- ---------------------------------------------------------------------
-- chat_conversations
--   user_id : NULL for guests. A guest conversation can be continued only
--             by someone who knows its random id.
--   context : conversation memory produced by the AI service (collected
--             requirements, products shown). Never sent to the browser.
-- ---------------------------------------------------------------------
CREATE TABLE chat_conversations (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     UUID REFERENCES users(id) ON DELETE CASCADE,
  title       VARCHAR(80) NOT NULL,
  context     JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_chat_conversations_user ON chat_conversations(user_id, updated_at DESC);

CREATE TRIGGER trg_chat_conversations_updated_at
  BEFORE UPDATE ON chat_conversations
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();

-- ---------------------------------------------------------------------
-- chat_messages
--   payload : products, comparison and quick replies of an assistant message
--   task_id : the agent task that produced it (visible in the Agent Monitor)
-- ---------------------------------------------------------------------
CREATE TABLE chat_messages (
  id               BIGSERIAL PRIMARY KEY,
  conversation_id  UUID NOT NULL REFERENCES chat_conversations(id) ON DELETE CASCADE,
  role             VARCHAR(10) NOT NULL,
  content          TEXT NOT NULL,
  payload          JSONB,
  task_id          BIGINT REFERENCES agent_tasks(id) ON DELETE SET NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT chat_messages_role_check CHECK (role IN ('user', 'assistant'))
);

CREATE INDEX idx_chat_messages_conversation ON chat_messages(conversation_id, id);
