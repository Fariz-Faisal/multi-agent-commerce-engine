/**
 * Runs once before the whole test suite:
 * wipes the TEST database, applies all migrations and loads seed data.
 */
module.exports = async () => {
  process.env.NODE_ENV = 'test';
  const { pool } = require('../src/config/db');
  const { resetSchema, runMigrations } = require('../src/db/migrator');
  const { runSeeds } = require('../src/db/seeder');

  const silent = () => {};
  await resetSchema(pool);
  await runMigrations(pool, { log: silent });
  await runSeeds(pool, { log: silent });
  await pool.end();
};
