/**
 * Data access for the AI Shopping Assistant (Module 6).
 */
const db = require('../config/db');

/**
 * A conversation this visitor may use, or null. Conversations of logged-in
 * users belong to them only; guest conversations are found by their random id.
 */
async function findConversation(id, userId) {
  const { rows } = await db.query(
    'SELECT id, title, context FROM chat_conversations WHERE id = $1 AND (user_id IS NULL OR user_id = $2)',
    [id, userId || null]
  );
  return rows[0] || null;
}

async function list(userId) {
  const { rows } = await db.query(
    'SELECT id, title, updated_at FROM chat_conversations WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 20',
    [userId]
  );
  return rows.map((r) => ({ id: r.id, title: r.title, updatedAt: r.updated_at }));
}

async function messages(conversationId) {
  const { rows } = await db.query(
    `SELECT id, role, content, payload, created_at FROM (
       SELECT * FROM chat_messages WHERE conversation_id = $1 ORDER BY id DESC LIMIT 100) m ORDER BY id`,
    [conversationId]
  );
  return rows.map((r) => ({ id: r.id, role: r.role, content: r.content, ...(r.payload || {}), createdAt: r.created_at }));
}

/** Store a question with its answer, creating the conversation on the first message. */
async function saveExchange({ conversationId, userId, message, reply, payload, context, taskId }) {
  return db.withTransaction(async (client) => {
    let id = conversationId;
    if (id) {
      const { rowCount } = await client.query('UPDATE chat_conversations SET context = $2 WHERE id = $1', [id, JSON.stringify(context)]);
      if (!rowCount) return null; // deleted while the answer was prepared
    } else {
      const title = message.length > 60 ? `${message.slice(0, 57)}...` : message;
      const { rows } = await client.query(
        'INSERT INTO chat_conversations (user_id, title, context) VALUES ($1, $2, $3) RETURNING id',
        [userId || null, title, JSON.stringify(context)]
      );
      id = rows[0].id;
    }
    await client.query("INSERT INTO chat_messages (conversation_id, role, content) VALUES ($1, 'user', $2)", [id, message]);
    const { rows } = await client.query(
      "INSERT INTO chat_messages (conversation_id, role, content, payload, task_id) VALUES ($1, 'assistant', $2, $3, $4) RETURNING id, created_at",
      [id, reply, JSON.stringify(payload), taskId]
    );
    return { conversationId: id, message: { id: rows[0].id, role: 'assistant', content: reply, ...payload, createdAt: rows[0].created_at } };
  });
}

async function remove(id, userId) {
  const { rowCount } = await db.query('DELETE FROM chat_conversations WHERE id = $1 AND user_id = $2', [id, userId]);
  return rowCount > 0;
}

module.exports = { findConversation, list, messages, saveExchange, remove };
