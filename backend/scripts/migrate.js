/**
 * Apply new SQL migrations.   npm run db:migrate
 */
const { pool } = require('../src/config/db');
const { runMigrations } = require('../src/db/migrator');

runMigrations(pool)
  .then(() => pool.end())
  .catch(async (error) => {
    console.error(error.message);
    await pool.end();
    process.exit(1);
  });
