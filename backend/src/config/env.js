/**
 * Centralized, validated configuration.
 *
 * Every setting comes from environment variables (backend/.env).
 * The server refuses to start if a required secret is missing or weak,
 * so no secret is ever hard-coded in source.
 */
const path = require('path');
require('dotenv').config({ path: path.resolve(__dirname, '../../.env') });

const NODE_ENV = process.env.NODE_ENV || 'development';
const isTest = NODE_ENV === 'test';
const isProduction = NODE_ENV === 'production';

function required(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable ${name}. See backend/.env.example.`);
  }
  return value;
}

const JWT_SECRET = required('JWT_SECRET');
if (JWT_SECRET.length < 32) {
  throw new Error('JWT_SECRET must be at least 32 characters long.');
}

const smtpConfigured = Boolean(process.env.SMTP_HOST && process.env.SMTP_FROM);

const env = {
  NODE_ENV,
  isTest,
  isProduction,
  isDevelopment: NODE_ENV === 'development',

  PORT: Number(process.env.PORT || 5000),
  FRONTEND_URL: process.env.FRONTEND_URL || 'http://localhost:5173',

  JWT_SECRET,
  JWT_EXPIRES_IN: process.env.JWT_EXPIRES_IN || '1d',
  AUTH_COOKIE_NAME: 'mice_token',
  // Secure cookies require HTTPS; enable in production.
  COOKIE_SECURE: process.env.COOKIE_SECURE === 'true' || isProduction,

  BCRYPT_ROUNDS: Number(process.env.BCRYPT_ROUNDS || (isTest ? 4 : 12)),
  PASSWORD_RESET_TTL_MINUTES: Number(process.env.PASSWORD_RESET_TTL_MINUTES || 15),

  SMTP: smtpConfigured
    ? {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true',
        user: process.env.SMTP_USER,
        pass: process.env.SMTP_PASS,
        from: process.env.SMTP_FROM,
      }
    : null,

  // Product search: false = guests may search (logged-in users' searches are
  // linked to their account); true = only logged-in users may search.
  SEARCH_REQUIRES_LOGIN: process.env.SEARCH_REQUIRES_LOGIN === 'true',

  // Uploaded product images (tests use a temporary folder)
  UPLOAD_DIR: process.env.UPLOAD_DIR || path.resolve(__dirname, '../../uploads'),

  // Python AI service
  AI_SERVICE_URL: process.env.AI_SERVICE_URL || 'http://127.0.0.1:8000',
  AI_SERVICE_KEY: process.env.AI_SERVICE_KEY || '',
  AI_SERVICE_TIMEOUT_MS: Number(process.env.AI_SERVICE_TIMEOUT_MS || 15000),
};

module.exports = env;
