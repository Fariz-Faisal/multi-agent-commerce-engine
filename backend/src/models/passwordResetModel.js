/**
 * Data access for password reset tokens.
 * Only SHA-256 hashes of tokens are stored.
 */
const db = require('../config/db');

/** Invalidate any outstanding tokens, then store a new one. */
async function createToken(userId, tokenHash, ttlMinutes, client = db) {
  await client.query(
    `UPDATE password_reset_tokens SET used_at = NOW()
      WHERE user_id = $1 AND used_at IS NULL`,
    [userId]
  );
  await client.query(
    `INSERT INTO password_reset_tokens (user_id, token_hash, expires_at)
     VALUES ($1, $2, NOW() + ($3 || ' minutes')::interval)`,
    [userId, tokenHash, String(ttlMinutes)]
  );
}

/**
 * Find a token that is unused and unexpired, locking the row so the same
 * token cannot be used twice by concurrent requests.
 */
async function findValidForUpdate(tokenHash, client) {
  const { rows } = await client.query(
    `SELECT id, user_id FROM password_reset_tokens
      WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
      FOR UPDATE`,
    [tokenHash]
  );
  return rows[0] ? { id: rows[0].id, userId: rows[0].user_id } : null;
}

async function markUsed(id, client) {
  await client.query('UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1', [id]);
}

module.exports = { createToken, findValidForUpdate, markUsed };
