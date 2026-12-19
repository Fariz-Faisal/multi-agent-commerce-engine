/**
 * requireRole(...roles)
 *
 * Role authorization. Must run after authenticateUser().
 *   router.get('/admin/users', authenticateUser(), requireRole('admin'), handler)
 *   router.get('/x', authenticateUser(), requireRole('seller', 'admin'), handler)
 */
const AppError = require('../utils/AppError');

const VALID_ROLES = ['customer', 'seller', 'admin'];

function requireRole(...allowedRoles) {
  const unknown = allowedRoles.filter((r) => !VALID_ROLES.includes(r));
  if (allowedRoles.length === 0 || unknown.length > 0) {
    // Programming error - fail loudly at startup, not at request time.
    throw new Error(`requireRole() called with invalid roles: ${unknown.join(', ') || '(none)'}`);
  }

  return (req, res, next) => {
    if (!req.user) return next(AppError.unauthorized());
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        AppError.forbidden(`This action requires the ${allowedRoles.join(' or ')} role.`)
      );
    }
    return next();
  };
}

module.exports = { requireRole, VALID_ROLES };
