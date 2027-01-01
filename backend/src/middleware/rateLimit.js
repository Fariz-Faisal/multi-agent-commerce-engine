/**
 * Rate limiting for sensitive endpoints (brute-force protection).
 * Disabled in the test environment so automated tests are not throttled.
 */
const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');

function limiter({ windowMinutes, max, message }) {
  if (env.isTest) return (req, res, next) => next();
  return rateLimit({
    windowMs: windowMinutes * 60 * 1000,
    limit: max,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    handler: (req, res) =>
      res.status(429).json({ success: false, error: { code: 'TOO_MANY_REQUESTS', message } }),
  });
}

/** Login / register: 20 attempts per 15 minutes per IP. */
const authLimiter = limiter({
  windowMinutes: 15,
  max: 20,
  message: 'Too many attempts. Please wait a few minutes and try again.',
});

/** Forgot / reset password: 5 requests per 15 minutes per IP. */
const passwordResetLimiter = limiter({
  windowMinutes: 15,
  max: 5,
  message: 'Too many password reset requests. Please try again later.',
});

/** Product search: 60 searches per minute per IP (each search runs the agent workflow). */
const searchLimiter = limiter({
  windowMinutes: 1,
  max: 60,
  message: 'Too many searches. Please wait a moment.',
});

/** Recommendations: loaded automatically with pages, so the limit is higher. */
const recommendationLimiter = limiter({
  windowMinutes: 1,
  max: 120,
  message: 'Too many requests. Please wait a moment.',
});

/** Shopping assistant: 30 messages per minute per IP. */
const assistantLimiter = limiter({
  windowMinutes: 1,
  max: 30,
  message: 'You are sending messages very quickly. Please wait a moment.',
});

/** Checkout: 10 attempts per 10 minutes per IP (declined test cards count too). */
const checkoutLimiter = limiter({
  windowMinutes: 10,
  max: 10,
  message: 'Too many checkout attempts. Please wait a few minutes.',
});

module.exports = { authLimiter, passwordResetLimiter, searchLimiter, recommendationLimiter, assistantLimiter, checkoutLimiter };
