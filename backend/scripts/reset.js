/**
 * DEVELOPMENT ONLY: drop all tables so migrations and seeds can be re-applied.
 *   npm run db:reset   (reset + migrate + seed)
 * Refuses to run when NODE_ENV=production.
 */
const { pool } = require('../src/config/db');
const { resetSchema } = require('../src/db/migrator');

resetSchema(pool)
  .then(() => {
    console.log('Database schema reset.');
    return pool.end();
  })
  .catch(async (error) => {
    console.error(error.message);
    await pool.end();
    process.exit(1);
  });
