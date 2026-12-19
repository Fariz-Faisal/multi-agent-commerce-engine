/**
 * authenticateUser()
 *
 * Verifies the JWT (from the httpOnly cookie, or an
 * "Authorization: Bearer <token>" header for API clients such as Postman),
 * then loads the user from the database on every request so that:
 *   - suspended accounts lose access immediately
 *   - tokens issued before a password change/reset are rejected
 *     (token_version mismatch)
 * On success, req.user = { id, fullName, email, role, ... }.
 */
const env = require('../config/env');
const AppError = require('../utils/AppError');
const { verifyAccessToken } = require('../utils/tokens');
const userModel = require('../models/userModel');

function extractToken(req) {
  const cookieToken = req.cookies?.[env.AUTH_COOKIE_NAME];
  if (cookieToken) return cookieToken;

  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) return header.slice(7).trim();
  return null;
}

function authenticateUser() {
  return async (req, res, next) => {
    const token = extractToken(req);
    if (!token) return next(AppError.unauthorized());

    let payload;
    try {
      payload = verifyAccessToken(token);
    } catch (error) {
      const expired = error.name === 'TokenExpiredError';
      return next(
        AppError.unauthorized(
          expired ? 'Your session has expired. Please log in again.' : 'Invalid authentication token.',
          expired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN'
        )
      );
    }

    const user = await userModel.findById(payload.sub);
    if (!user || user.tokenVersion !== payload.tv) {
      return next(AppError.unauthorized('Your session is no longer valid. Please log in again.', 'INVALID_TOKEN'));
    }
    if (user.accountStatus !== 'active') {
      return next(new AppError(403, 'ACCOUNT_SUSPENDED', 'This account has been suspended.'));
    }

    req.user = user;
    return next();
  };
}

/**
 * optionalAuthentication()
 * Sets req.user when a valid token is present; otherwise continues as a
 * guest (req.user stays undefined). Used by public endpoints that behave
 * slightly differently for logged-in users (e.g. search history).
 */
function optionalAuthentication() {
  const strict = authenticateUser();
  return (req, res, next) => {
    if (!extractToken(req)) return next();
    return strict(req, res, (error) => {
      if (error) req.user = undefined; // invalid/expired token -> treat as guest
      next();
    });
  };
}

module.exports = { authenticateUser, optionalAuthentication, extractToken };
