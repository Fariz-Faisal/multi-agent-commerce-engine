/**
 * Runs before every test file: force the test environment so db.js
 * connects to TEST_DATABASE_URL (never the development database).
 */
process.env.NODE_ENV = 'test';
process.env.UPLOAD_DIR = require('path').join(require('os').tmpdir(), 'mice-test-uploads');
if (!process.env.JWT_SECRET) {
  // Test-only secret; real secrets come from .env.
  process.env.JWT_SECRET = 'test-only-secret-that-is-at-least-32-characters-long';
}
