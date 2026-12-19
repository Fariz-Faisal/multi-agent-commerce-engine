/**
 * Entry point:  npm run dev  (auto-reload)  |  npm start
 */
const env = require('./config/env');
const { pool } = require('./config/db');
const { createApp } = require('./app');
const agentTaskModel = require('./models/agentTaskModel');

const app = createApp();

const server = app.listen(env.PORT, () => {
  console.log(`MICE backend running on http://localhost:${env.PORT} (${env.NODE_ENV})`);
  if (!env.SMTP && env.isDevelopment) {
    console.log('SMTP not configured: password reset links will be printed in this console.');
  }
  // Tasks interrupted by a previous crash/restart are marked FAILED.
  agentTaskModel
    .failStale(10)
    .then((n) => n && console.log(`Marked ${n} interrupted agent task(s) as FAILED.`))
    .catch((error) => console.error('Could not clean up stale tasks:', error.message));
});

async function shutdown(signal) {
  console.log(`${signal} received, shutting down...`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
