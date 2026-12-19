/**
 * /api/auth
 */
const { Router } = require('express');
const controller = require('../controllers/authController');
const { validate } = require('../middleware/validate');
const { authenticateUser } = require('../middleware/authenticate');
const { authLimiter, passwordResetLimiter } = require('../middleware/rateLimit');
const schemas = require('../validators/userSchemas');

const router = Router();

router.post('/register', authLimiter, validate(schemas.registerSchema), controller.register);
router.post('/login', authLimiter, validate(schemas.loginSchema), controller.login);
router.post('/logout', controller.logout);
router.get('/me', authenticateUser(), controller.me);
router.post(
  '/forgot-password',
  passwordResetLimiter,
  validate(schemas.forgotPasswordSchema),
  controller.forgotPassword
);
router.post(
  '/reset-password',
  passwordResetLimiter,
  validate(schemas.resetPasswordSchema),
  controller.resetPassword
);

module.exports = router;
