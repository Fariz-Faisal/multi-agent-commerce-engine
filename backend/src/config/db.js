/**
 * PostgreSQL connection pool (shared by the whole backend).
 *
 * Connection settings come only from environment variables (.env),
 * never from source code.
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const { Pool } = require('pg');

// Tests run against a separate database so development data is never touched.
const isTest = process.env.NODE_ENV === 'test';
const connectionString = isTest ? process.env.TEST_DATABASE_URL : process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    `${isTest ? 'TEST_DATABASE_URL' : 'DATABASE_URL'} is not set. ` +
      'Copy backend/.env.example to backend/.env and fill it in.'
  );
}

const pool = new Pool({
  connectionString,
  max: Number(process.env.DB_POOL_MAX || 10),
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
});

// NUMERIC columns (e.g. price) arrive as strings by default; return numbers.
const { types } = require('pg');
types.setTypeParser(1700, (value) => (value === null ? null : parseFloat(value)));
// BIGINT (agent task IDs) -> number. Safe: task IDs will not exceed 2^53.
types.setTypeParser(20, (value) => (value === null ? null : parseInt(value, 10)));

/** Run a single query. */
const query = (text, params) => pool.query(text, params);

/**
 * Run several queries inside one transaction.
 * Usage: await withTransaction(async (client) => { await client.query(...) })
 */
async function withTransaction(callback) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await callback(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { pool, query, withTransaction };
