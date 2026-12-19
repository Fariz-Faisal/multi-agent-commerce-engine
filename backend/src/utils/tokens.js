/**
 * Token helpers.
 *   - JWT access tokens (signed with JWT_SECRET, carry token_version)
 *   - Password reset tokens (random; only the SHA-256 hash is stored)
 */
const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const env = require('../config/env');

function signAccessToken(user) {
  return jwt.sign(
    { sub: user.id, role: user.role, tv: user.tokenVersion },
    env.JWT_SECRET,
    { expiresIn: env.JWT_EXPIRES_IN, issuer: 'mice-backend' }
  );
}

function verifyAccessToken(token) {
  return jwt.verify(token, env.JWT_SECRET, { issuer: 'mice-backend' });
}

function generateResetToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

// Cookie lifetime matches the JWT lifetime. jsonwebtoken already understands
// JWT_EXPIRES_IN values such as "1d" or "12h", so we derive the duration from
// a sample token once at startup instead of re-implementing that parsing.
const TOKEN_LIFETIME_MS = (() => {
  const sample = jwt.decode(signAccessToken({ id: 'sample', role: 'customer', tokenVersion: 0 }));
  return (sample.exp - sample.iat) * 1000;
})();

/** Options for the httpOnly auth cookie (not readable by JavaScript). */
function authCookieOptions() {
  const maxAgeMs = TOKEN_LIFETIME_MS;
  return {
    httpOnly: true,
    secure: env.COOKIE_SECURE,
    sameSite: 'lax',
    path: '/',
    maxAge: maxAgeMs,
  };
}

module.exports = {
  signAccessToken,
  verifyAccessToken,
  generateResetToken,
  hashToken,
  authCookieOptions,
};
