/**
 * Load reference data and the demo product catalog.   npm run db:seed
 */
const { pool } = require('../src/config/db');
const { runSeeds } = require('../src/db/seeder');

runSeeds(pool)
  .then(() => pool.end())
  .catch(async (error) => {
    console.error(`Seeding failed: ${error.message}`);
    await pool.end();
    process.exit(1);
  });
